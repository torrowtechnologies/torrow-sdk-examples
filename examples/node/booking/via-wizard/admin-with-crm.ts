/**
 * Владелец услуги с системой лояльности (CRM) записывает клиента через мастер записи:
 * без выбранной карты мастер останавливается на шаге Consumer (`loyaltyCardsAvailable: true`),
 * карту клиента находят через `listLoyaltyCards` и передают в `choice.loyaltyCardId`.
 * Свой профиль клиентом владелец не выбирает: участника заказа SDK отправляет без профиля, клиента сервер берёт с карты.
 * Пример сам создаёт CRM, карту клиента и услугу, проверяет карту участника-потребителя заказа и всё удаляет.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/admin-with-crm.ts
 */
import {
  AnyoneAccess,
  BookingSlotsLayoutKind,
  BookingWizardStatus,
  BookingWizardStepKind,
  CaseParticipantType,
  LoyaltyCardIssueType,
  LoyaltyCardUpdateKeyInformation,
  LoyaltyCardUpdateNonKeyInformation,
  type LoyaltySystemItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import {
  createDemoService,
  deleteDemoService,
  requireExampleId,
  resolveDemoProfileId,
  type CreatedDemoService,
} from "../../_shared/demo-service.js";
import { simpleRegisterSpec } from "../../_shared/demo-service-specs/simple-register.js";
import { EXAMPLE_CLIENT_FIELD_VALUES } from "../../_shared/service-client-fields.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

// Временная CRM услуги: карты выдаёт владелец вручную.
const loyaltySystemDraft: LoyaltySystemItemForCreateOrUpdate = {
  loyaltyCardIssueType: LoyaltyCardIssueType.Manual,
  loyaltyCardAnyoneAccess: AnyoneAccess.None,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyDisallowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyDisallowed,
  name: "SDK bookings admin-with-crm (temp)",
  description: "Temporary loyalty system for the booking wizard example.",
};

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/bookings-admin-crm" });
  const profileId = await resolveDemoProfileId(client);
  let loyaltySystemId: string | undefined;
  let cardId: string | undefined;
  let created: CreatedDemoService | undefined;
  const caseIds: string[] = [];

  try {
    // 1. CRM и карта клиента в ней (клиент примера — собственный профиль владельца).
    loyaltySystemId = requireExampleId(await client.loyalty.systems.create(loyaltySystemDraft, { profileId }), "CRM");
    cardId = requireExampleId(
      await client.loyalty.systems.createLoyaltyCard(loyaltySystemId, { profileId, basisItemId: null }),
      "Карта",
    );
    console.log(JSON.stringify({ loyaltySystemId, cardId }));

    // 2. Услуга, подключённая к CRM (loyaltyTransactionPropertiesList).
    created = await createDemoService(client, simpleRegisterSpec, {
      runId: String(Date.now()),
      loyaltySystemIds: [loyaltySystemId],
    });
    const resourceGroupId = created.groupIds.get("master");
    const resource = created.resources.get("master")?.item;
    if (!resourceGroupId || !resource) {
      throw new Error("Нет groupId/resource master.");
    }

    // 3. Мастер: ресурс и первый свободный слот.
    let result = await client.bookings.start({ service: created.service });
    if (result.step.kind !== BookingWizardStepKind.Resource) {
      throw new Error(`Ожидался шаг Resource, получен ${result.step.status}/${String(result.step.kind)}.`);
    }
    result = await client.bookings.next(result.session, {
      kind: BookingWizardStepKind.Resource,
      resourceGroupId,
      resources: [{ resourceId: requireExampleId(resource, "master"), amount: 1, resource }],
    });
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
    result = await client.bookings.next(result.session, { kind: BookingWizardStepKind.Time, timePeriod: slot });

    // 4. У услуги есть CRM: владелец без карты клиента остаётся на шаге Consumer, карту можно выбрать
    // (`loyaltyCardsAvailable` и access token у клиента SDK).
    if (result.step.kind !== BookingWizardStepKind.Consumer) {
      throw new Error(`Ожидался шаг Consumer, получен ${result.step.status}/${String(result.step.kind)}.`);
    }
    const consumer = result.step.detail;
    if (!consumer.loyaltyCardsAvailable) {
      throw new Error(`Ожидалось loyaltyCardsAvailable: ${JSON.stringify(consumer)}.`);
    }
    console.log(
      JSON.stringify({
        step: result.step.kind,
        loyaltyCardsAvailable: consumer.loyaltyCardsAvailable,
      }),
    );

    // 5. Владелец ищет карту клиента в CRM услуги и выбирает её.
    const cards = await client.bookings.listLoyaltyCards(result.session, { take: 50 });
    const card = cards.items.find((item) => item.id === cardId);
    if (!card) {
      throw new Error(`listLoyaltyCards: карта ${cardId} не найдена среди ${cards.items.length}.`);
    }
    result = await client.bookings.next(result.session, {
      kind: BookingWizardStepKind.Consumer,
      loyaltyCardId: requireExampleId(card, "Карта"),
    });

    // Услуга требует имя и email клиента (у CRM контакт обязателен), а у карты без сведений их нет: мастер
    // остаётся на шаге Consumer, и владелец вносит сведения клиента сам.
    if (
      result.step.status === BookingWizardStatus.InputRequired &&
      result.step.kind === BookingWizardStepKind.Consumer
    ) {
      result = await client.bookings.next(result.session, {
        kind: BookingWizardStepKind.Consumer,
        consumerInformation: { fields: [...EXAMPLE_CLIENT_FIELD_VALUES] },
      });
    }
    if (result.step.status !== BookingWizardStatus.ReadyToCreate) {
      throw new Error(`Ожидался ReadyToCreate, получен ${result.step.status}/${String(result.step.kind)}.`);
    }

    // 6. Заказ с картой: карта записана у участника-потребителя.
    const { session: booked } = await client.bookings.create(result.session);
    const caseId = requireExampleId({ id: booked.caseId }, "Заказ");
    caseIds.push(caseId);

    // Строка списка участников — CaseParticipantView: участие (роль, карта) лежит в caseParticipation.
    const participants = await client.cases.listCaseParticipants(caseId);
    const consumerLoyaltyCardId = participants.find(
      (participant) => participant.caseParticipation?.caseParticipantType === CaseParticipantType.Consumer,
    )?.caseParticipation?.loyaltyCardId;
    if (consumerLoyaltyCardId !== cardId) {
      throw new Error(`У потребителя заказа карта ${String(consumerLoyaltyCardId)}, ожидалась ${cardId}.`);
    }
    console.log(JSON.stringify({ caseId, consumerLoyaltyCardId }));
    console.log("bookings admin-with-crm — OK");
  } finally {
    // Заказ и услуга → карта → CRM (cascade программы карты не удаляет).
    if (created) {
      await deleteDemoService(client, created, { caseIds });
    }
    if (cardId) {
      await client.loyalty.cards.delete(cardId, { cascade: true, withPinnedItems: false });
    }
    if (loyaltySystemId) {
      await client.loyalty.systems.delete(loyaltySystemId, { cascade: true, withPinnedItems: false });
    }
  }
}

main().catch((error: unknown) => {
  console.error("bookings admin-with-crm — FAILED");
  console.error(error);
  process.exit(1);
});
