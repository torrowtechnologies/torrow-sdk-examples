/**
 * Платная заявка Appeal: оплата подключена к существующей услуге через `services.setPaymentResources`, запись — через
 * booking wizard. Мастер спрашивает способ оплаты по группе оплаты, `bookings.create` без способа отказывает до HTTP.
 * Создаёт способ оплаты Cash и услугу Appeal без оплаты, проверяет каждое состояние и удаляет свои элементы;
 * сессия — через общий auth helper (env только для auth).
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/appeal-payment-group.ts
 * @exampleMutates true
 */
import {
  BookingWizardStatus,
  BookingWizardStepKind,
  CaseParticipantType,
  InformationFieldRequirementType,
  InformationFieldType,
  PaymentProviderErrorReason,
  PaymentProviderType,
  ServiceCheckInWizardStepType,
  ServiceType,
  TorrowSdkError,
  TorrowSdkErrorDomain,
  TorrowSdkRequestState,
  UsageType,
  type BookingWizardResult,
  type ServiceItem,
} from "@torrow/sdk-client";
import { ServiceBuilder } from "@torrow/sdk-client/builders";
import { EXAMPLE_CLIENT_NAME, EXAMPLE_CLIENT_NAME_FIELD_NAME } from "../../_shared/service-client-fields.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

// Данные элементов — литералы; env используется только общим auth helper.
const runId = Date.now().toString(36);

/** Имя поля телефона клиента: совпадает в требовании услуги и в ответе на шаге Consumer. */
const PHONE_FIELD_NAME = "Телефон";
/** Тестовый телефон клиента для чека. */
const CUSTOMER_PHONE = "+79990000000";

/** Проверяет прочитанную оплату услуги: одна группа с ожидаемым способом и один шаг оплаты последним. */
function assertPaymentWithStep(service: ServiceItem, paymentGroupId: string, cashId: string): void {
  const groups = (service.resourceGroupList ?? []).filter((group) => group.usageType === UsageType.Payment);
  const steps = service.stepDescriptionList ?? [];
  if (groups.length !== 1 || groups[0]?.groupId !== paymentGroupId || groups[0].resourceIdList?.[0] !== cashId) {
    throw new Error("Ожидалась одна группа оплаты со способом Cash");
  }
  if (steps.length !== 1 || steps[0]?.stepType !== ServiceCheckInWizardStepType.Payment) {
    throw new Error("Appeal с оплатой должна хранить один шаг оплаты, как сохраняет приложение");
  }
}

/** Требует шаг мастера ожидаемого статуса и вида (вид есть только у `InputRequired`). */
function expectStep(result: BookingWizardResult, status: BookingWizardStatus, kind?: BookingWizardStepKind): void {
  if (result.step.status !== status || result.step.kind !== kind) {
    throw new Error(`Ожидался шаг ${status}/${kind}, получен ${result.step.status}/${result.step.kind ?? "-"}`);
  }
}

async function main(): Promise<void> {
  // Открыть сессию и выбрать профиль: в нём создаются способ оплаты и услуга.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/appeal-payment-group" });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временных элементов");
  }

  let cashId: string | undefined;
  let serviceId: string | undefined;
  let caseId: string | undefined;
  let primary: unknown;
  try {
    // Способ оплаты создаётся в профиле до подключения: связь с услугой — только resourceIdList группы оплаты.
    const cash = await client.resources.create(
      {
        name: `SDK appeal payment: Наличные (${runId})`,
        usageType: UsageType.Payment,
        paymentProperties: { paymentProviderType: PaymentProviderType.Cash, waitForConfirmation: false },
      },
      { profileId },
    );
    if (!cash.id) {
      throw new Error("Create не вернул ID способа оплаты");
    }
    cashId = cash.id;
    console.log("Создать способ оплаты Cash: OK");

    // Заявка Appeal без шагов и без оплаты. Имя и контакт клиента — как требует редактор приложения (SDK требует
    // контакт только при CRM). При оплате на этот телефон уходит чек.
    const built = ServiceBuilder.create({
      name: `SDK appeal-payment-group (${runId})`,
      description: "Временная услуга примера оплаты заявки",
      participateFieldRequirements: {
        participateFieldRequirementList: [
          {
            participationFieldType: InformationFieldType.FullName,
            participationFieldRequirementType: InformationFieldRequirementType.Required,
            name: EXAMPLE_CLIENT_NAME_FIELD_NAME,
          },
          {
            participationFieldType: InformationFieldType.MainPhone,
            participationFieldRequirementType: InformationFieldRequirementType.Required,
            name: PHONE_FIELD_NAME,
          },
        ],
      },
    })
      .withType(ServiceType.Appeal)
      .build();
    const service = await client.services.create(built.body, { profileId });
    if (!service.id) {
      throw new Error("Create не вернул ID услуги");
    }
    serviceId = service.id;
    console.log("Создать заявку Appeal без оплаты:", JSON.stringify({ serviceId }));

    // Подключить оплату к существующей услуге: группа оплаты и шаг оплаты (как у приложения и ServiceBuilder).
    const connected = await client.services.setPaymentResources(serviceId, [cashId]);
    if (!connected.changed || !connected.paymentGroupId) {
      throw new Error("Подключение оплаты должно записать группу оплаты");
    }
    const paid = await client.services.get(serviceId);
    assertPaymentWithStep(paid, connected.paymentGroupId, cashId);
    console.log("Подключить оплату и проверить чтением:", JSON.stringify({ paymentGroupId: connected.paymentGroupId }));

    // Мастер записи: у заявки нет времени и ресурсов, первый шаг — выбор способа оплаты.
    const started = await client.bookings.start({ service: paid });
    expectStep(started, BookingWizardStatus.InputRequired, BookingWizardStepKind.Payment);

    // Деталь шага Payment называет группу оплаты — ту же, что вернул setPaymentResources.
    if (
      started.step.kind !== BookingWizardStepKind.Payment ||
      started.step.detail.resourceGroupId !== connected.paymentGroupId
    ) {
      throw new Error("Деталь шага Payment должна нести id группы оплаты услуги");
    }

    // Без способа оплаты заказ не создаётся: отказ до HTTP той же причиной, что у сервера.
    const refusal = await client.bookings.create(started.session).then(
      () => undefined,
      (cause: unknown) => cause,
    );
    if (
      !(refusal instanceof TorrowSdkError) ||
      refusal.request !== TorrowSdkRequestState.NotStarted ||
      refusal.detail?.domain !== TorrowSdkErrorDomain.PaymentProvider ||
      refusal.detail.reason !== PaymentProviderErrorReason.PaymentResourceRequired
    ) {
      throw refusal instanceof Error ? refusal : new Error("Ожидался отказ create без способа оплаты");
    }
    console.log("Отказ create без способа оплаты:", JSON.stringify({ reason: refusal.detail.reason }));

    // Кандидаты — по группе оплаты; единственный способ хост выбирает сам. Строка списка — `ResourceView`: её id —
    // `itemObject.id`, а сама строка уходит в выбор снимком, и мастер не читает способ оплаты повторно.
    const candidates = await client.bookings.listPaymentResources(started.session);
    const candidate = candidates.items[0];
    const candidateId = candidate?.itemObject?.id;
    if (candidates.items.length !== 1 || !candidateId || candidateId !== cashId) {
      throw new Error("Ожидался единственный кандидат — созданный способ Cash");
    }
    const afterPayment = await client.bookings.next(started.session, {
      kind: BookingWizardStepKind.Payment,
      paymentResourceId: candidateId,
      paymentResource: candidate,
    });

    // Имя клиента и телефон для чека. Шаг Consumer приходит, только если их не заполнил профиль клиента: заполненный
    // профиль мастер подставляет сам и сразу отвечает ReadyToCreate.
    const ready =
      afterPayment.step.kind === BookingWizardStepKind.Consumer
        ? await client.bookings.next(afterPayment.session, {
            kind: BookingWizardStepKind.Consumer,
            consumerInformation: {
              fields: [
                {
                  participationFieldType: InformationFieldType.FullName,
                  name: EXAMPLE_CLIENT_NAME_FIELD_NAME,
                  value: EXAMPLE_CLIENT_NAME,
                },
                {
                  participationFieldType: InformationFieldType.MainPhone,
                  name: PHONE_FIELD_NAME,
                  value: CUSTOMER_PHONE,
                },
              ],
            },
          })
        : afterPayment;
    const phone = ready.session.selection.consumer?.consumerInformation?.fields?.find(
      (field) => field.participationFieldType === InformationFieldType.MainPhone,
    )?.value;
    if (!phone) {
      throw new Error("В сведениях клиента нет телефона для чека");
    }
    expectStep(ready, BookingWizardStatus.ReadyToCreate);
    console.log("Пройти мастер до ReadyToCreate: OK");

    // Создать заказ: способ оплаты уходит строкой группы оплаты.
    const created = await client.bookings.create(ready.session);
    caseId = created.session.caseId;
    if (!caseId) {
      throw new Error("bookings.create не вернул caseId");
    }

    // Способ оплаты записан участнику-потребителю. Билета на оплату нет: у заявки без цены нечего оплачивать
    // (платная запись с билетом — salon-payment.ts).
    const participants = await client.cases.listCaseParticipants(caseId);
    const consumer = participants.find(
      (entry) => entry.caseParticipation?.caseParticipantType === CaseParticipantType.Consumer,
    );
    const booked = consumer?.caseParticipation?.bookingResourceList ?? [];
    if (consumer?.paymentResource?.id !== cashId || !booked.some((row) => row.id === cashId)) {
      throw new Error("У потребителя заказа ожидался выбранный способ оплаты Cash");
    }
    console.log("Создать заказ и проверить способ оплаты потребителя:", JSON.stringify({ caseId }));
  } catch (cause) {
    primary = cause;
  }

  // Очистка: заказ, услуга (она ссылается на способ оплаты), способ оплаты. Ошибка очистки не скрывает
  // первичную ошибку сценария.
  const cleanupErrors: string[] = [];
  const cleanup = async (label: string, run: () => Promise<unknown>): Promise<void> => {
    try {
      await run();
    } catch {
      cleanupErrors.push(label);
    }
  };
  if (caseId) {
    const id = caseId;
    await cleanup(`cancel case ${id}`, () => client.cases.cancelCase(id, { userMessage: "Очистка SDK-примера" }));
    await cleanup(`case ${id}`, () => client.cases.delete(id));
  }
  if (serviceId) {
    const id = serviceId;
    await cleanup(`service ${id}`, () => client.services.delete(id));
  }
  if (cashId) {
    const id = cashId;
    await cleanup(`payment resource ${id}`, () => client.resources.delete(id));
  }
  if (primary) {
    throw primary;
  }
  if (cleanupErrors.length > 0) {
    throw new Error("Не удалось удалить временные элементы: " + cleanupErrors.join(", "));
  }
  console.log("appeal-payment-group: все шаги выполнены, временные элементы удалены — OK");
}

void main().catch((cause: unknown) => {
  console.error("booking via-wizard appeal-payment-group — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }
  process.exitCode = 1;
});
