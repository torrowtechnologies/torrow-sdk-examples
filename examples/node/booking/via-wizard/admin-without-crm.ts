/**
 * Владелец услуги без системы лояльности (CRM) записывает клиента через мастер записи:
 * карту клиента не выбирают; шаг Consumer (если мастер его спросит) нужен только ради обязательных полей клиента,
 * которые задала услуга. Без CRM SDK не требует от услуги ни имени, ни контакта.
 * `listLoyaltyCards` и запрос смены карты отказывают машинной причиной `LoyaltyCardsUnavailable`.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/admin-without-crm.ts
 */
import {
  BookingSlotsLayoutKind,
  BookingWizardErrorReason,
  BookingWizardStatus,
  BookingWizardStepKind,
  TorrowSdkError,
  TorrowSdkErrorDomain,
  type BookingWizardResult,
} from "@torrow/sdk-client";
import { createDemoService, deleteDemoService, requireExampleId } from "../../_shared/demo-service.js";
import { simpleRegisterSpec } from "../../_shared/demo-service-specs/simple-register.js";
import { EXAMPLE_CLIENT_FIELD_VALUES } from "../../_shared/service-client-fields.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

/** Проверяет, что вызов отказал с `BookingWizardErrorReason.LoyaltyCardsUnavailable`. */
async function expectLoyaltyCardsUnavailable(label: string, call: () => Promise<unknown>): Promise<void> {
  try {
    await call();
  } catch (error) {
    if (
      error instanceof TorrowSdkError &&
      error.detail?.domain === TorrowSdkErrorDomain.BookingWizard &&
      error.detail.reason === BookingWizardErrorReason.LoyaltyCardsUnavailable
    ) {
      console.log(JSON.stringify({ call: label, category: error.category, reason: error.detail.reason }));

      return;
    }
    throw error;
  }
  throw new Error(`${label}: ожидался отказ LoyaltyCardsUnavailable.`);
}

async function main(): Promise<void> {
  // Сессия владельца; услуга без loyaltyTransactionPropertiesList, с обязательными именем и email клиента (createDemoService).
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/bookings-admin-no-crm" });
  const created = await createDemoService(client, simpleRegisterSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    const resourceGroupId = created.groupIds.get("master");
    const resource = created.resources.get("master")?.item;
    if (!resourceGroupId || !resource) {
      throw new Error("Нет groupId/resource master.");
    }
    const seenKinds: Array<string | undefined> = [];
    const track = (result: BookingWizardResult): BookingWizardResult => {
      seenKinds.push(result.step.kind);

      return result;
    };

    // 1. Старт владельцем услуги: свой профиль клиентом он не выбирает; первый шаг — выбор мастера.
    let result = track(await client.bookings.start({ service: created.service }));
    if (result.step.kind !== BookingWizardStepKind.Resource) {
      throw new Error(`Ожидался шаг Resource, получен ${result.step.status}/${String(result.step.kind)}.`);
    }
    result = track(
      await client.bookings.next(result.session, {
        kind: BookingWizardStepKind.Resource,
        resourceGroupId,
        resources: [{ resourceId: requireExampleId(resource, "master"), amount: 1, resource }],
      }),
    );

    // 2. Время: первый свободный слот.
    if (result.step.kind !== BookingWizardStepKind.Time) {
      throw new Error(`Ожидался шаг Time, получен ${result.step.status}/${String(result.step.kind)}.`);
    }
    const layout = await client.bookings.listSlots(result.session, {
      layout: BookingSlotsLayoutKind.Flat,
      searchPeriod: { from: created.window.scheduleBeginning, to: created.window.scheduleEnding },
      maxSlots: 1,
    });
    const slot = layout.layout === BookingSlotsLayoutKind.Flat ? layout.slots[0] : undefined;
    if (!slot) {
      throw new Error("listSlots: нет свободных слотов.");
    }
    result = track(await client.bookings.next(result.session, { kind: BookingWizardStepKind.Time, timePeriod: slot }));

    // 3. Шаг Consumer появляется, только если профиль владельца не заполнил обязательные имя и email клиента.
    // Без CRM он нужен лишь ради полей: карту выбрать нельзя, поэтому ответ — только значения полей.
    if (result.step.kind === BookingWizardStepKind.Consumer) {
      const consumer = result.step.detail;
      if (consumer.loyaltyCardsAvailable) {
        throw new Error(`Без CRM ожидалось loyaltyCardsAvailable=false: ${JSON.stringify(consumer)}.`);
      }

      // Пустые поля черновика заполняются тестовыми значениями клиента того же типа.
      const fields = consumer.draftFields.map((field) => ({
        participationFieldType: field.participationFieldType,
        name: field.name,
        value:
          field.value ??
          EXAMPLE_CLIENT_FIELD_VALUES.find((sample) => sample.participationFieldType === field.participationFieldType)
            ?.value ??
          "SDK example",
      }));
      result = track(
        await client.bookings.next(result.session, {
          kind: BookingWizardStepKind.Consumer,
          consumerInformation: { fields },
        }),
      );
    }

    // 4. Услуга без CRM: владелец не обязан выбирать карту — ReadyToCreate без выбора карты.
    if (result.step.status !== BookingWizardStatus.ReadyToCreate) {
      throw new Error(`Ожидался ReadyToCreate, получен ${result.step.status}/${String(result.step.kind)}.`);
    }

    // 5. Карту выбрать нельзя: машинная причина вместо голого InvalidInput, HTTP не выполняется.
    const readySession = result.session;
    await expectLoyaltyCardsUnavailable("listLoyaltyCards", () => client.bookings.listLoyaltyCards(readySession));
    await expectLoyaltyCardsUnavailable("next(requestLoyaltyCardChange)", () =>
      client.bookings.next(readySession, { kind: BookingWizardStepKind.Consumer, requestLoyaltyCardChange: true }),
    );

    // 6. Заказ создаётся без карты клиента.
    const { session: booked } = await client.bookings.create(readySession);
    caseIds.push(requireExampleId({ id: booked.caseId }, "Заказ"));
    console.log(JSON.stringify({ steps: seenKinds, caseId: booked.caseId, loyaltyCardId: null }));
    console.log("bookings admin-without-crm — OK");
  } finally {
    // Заказ, ресурсы и услуга примера.
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("bookings admin-without-crm — FAILED");
  console.error(error);
  process.exit(1);
});
