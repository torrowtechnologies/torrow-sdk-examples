/**
 * Платная запись через booking wizard со способом оплаты Tinkoff: отказ провайдера и отказ SDK без контакта клиента.
 *
 * ДАННЫЕ ОПЛАТЫ НАМЕРЕННО НЕВАЛИДНЫ: терминал Tinkoff выдуманный (`1700000000009DEMO` в spec), поэтому
 * `bookings.create` падает с ошибкой настройки оплаты. Это ожидаемый исход, а не сбой примера: пример печатает
 * `OK`, только если отказ именно такой, и бросает «Поведение сервера изменилось: …», если исход другой.
 *
 * Строго фиксирует два исхода в одном запуске (handoff R6.3):
 * 1. Невалидный терминал, email клиента есть → сервер отвечает именованной ошибкой `PAYMENT_PROVIDER_MISCONFIGURED`
 *    (211315, HTTP 409), SDK бросает `PaymentProvider` / `ProviderMisconfigured` (код Tinkoff `501`, провайдер
 *    `Tinkoff`, категория `InvalidState`, русский `publicMessage`) и effect `CreateOrder: NotApplied` — сервер удалил
 *    сохранённый до отказа заказ и подтвердил это признаком отката; что заказа нет, пример проверяет чтением.
 * 2. Клиент без email и телефона → `bookings.create` отказывает до HTTP (`InvalidInput`); заказа нет.
 * Пароль терминала — новый на каждый запуск; `password` и `paymentProperties` в лог не выводятся.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/salon-payment-tinkoff.ts
 */
import { randomUUID } from "node:crypto";
import {
  ApiErrorName,
  ItemViewSortCondition,
  PaymentProviderEffectStep,
  PaymentProviderType,
  PaymentProviderErrorReason,
  TorrowSdkEffectState,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  TorrowSdkErrorDomain,
  type BookingWizardSession,
  type TorrowClient,
} from "@torrow/sdk-client";
import { createDemoService, deleteDemoService, type CreatedDemoService } from "../../_shared/demo-service.js";
import {
  createSalonPaymentTinkoffSpec,
  salonPaymentTinkoffBookingPlan,
} from "../../_shared/demo-service-specs/salon-payment-tinkoff.js";
import { advanceViaWizardToCreate } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

const serverChanged = (what: string): Error => new Error(`Поведение сервера изменилось: ${what}`);

/** Код Tinkoff «терминал не найден» — ожидаемый ответ на выдуманный терминал. */
const TINKOFF_TERMINAL_NOT_FOUND = "501";

/**
 * Только безопасные метаданные ошибки: без тела ответа, URL и параметров способа оплаты. `publicMessage` безопасен:
 * сервер передаёт в нём текст ошибки провайдера без стека и запроса.
 */
function describeError(error: unknown): string {
  if (!(error instanceof TorrowSdkError)) {
    return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  }
  const detail = error.detail;

  return JSON.stringify({
    category: error.category,
    status: error.http?.status,
    apiCode: error.http?.apiCode,
    apiErrorName: error.http?.apiErrorName,
    domain: detail?.domain,
    reason: detail && "reason" in detail ? detail.reason : undefined,
    providerCode: detail?.domain === TorrowSdkErrorDomain.PaymentProvider ? detail.providerCode : undefined,
    providerType: detail?.domain === TorrowSdkErrorDomain.PaymentProvider ? detail.providerType : undefined,
    createOrder: error.getEffectState(PaymentProviderEffectStep.CreateOrder),
    publicMessage: error.publicMessage,
  });
}

/** Вызывает `bookings.create` и возвращает отказ; успех — изменение поведения (заказ уходит в очистку). */
async function expectCreateRejected(
  client: TorrowClient,
  session: BookingWizardSession,
  caseIds: string[],
  scenario: string,
): Promise<unknown> {
  try {
    const created = await client.bookings.create(session);
    if (created.session.caseId) {
      caseIds.push(created.session.caseId);
    }
  } catch (error) {
    return error;
  }
  throw serverChanged(`${scenario}: bookings.create создал заказ, ожидался отказ.`);
}

/**
 * Проверка «заказа нет» чтением. caseId до клиента не доходит (create отклонён), поэтому читать по ID нечего —
 * читается личный список событий: заказ на свою услугу попадает в него (профиль — и владелец услуги, и клиент),
 * а удалённые элементы без `includeDeleted` не возвращаются. При отказе провайдера сервер
 * (`ServiceController.CreateOrder`) уже сохранил заказ и удаляет его до ответа компенсацией; подтвердив удаление, он
 * ставит признак отката, и SDK даёт `CreateOrder: NotApplied`. Событие этой услуги после такого отказа — расхождение.
 * Услуга создана в этом запуске, так что фильтр по `serviceId` не задевает чужие данные; `lmFrom` сужает выборку.
 */
async function expectNoOrder(
  client: TorrowClient,
  created: CreatedDemoService,
  since: Date,
  caseIds: string[],
  scenario: string,
): Promise<void> {
  const { items: cases } = await client.cases.list({
    lmFrom: since,
    sort: ItemViewSortCondition.LastModifiedDesc,
    take: 100,
  });
  const leftovers = cases.filter((item) => item.serviceId === created.serviceId);
  if (leftovers.length > 0) {
    caseIds.push(...leftovers.flatMap((item) => (item.id ? [item.id] : [])));
    throw serverChanged(`${scenario}: после отказа create у услуги есть заказ (${leftovers.length}).`);
  }
}

async function main(): Promise<void> {
  // Открыть сессию и создать салон со способом оплаты Tinkoff; пароль терминала — новый на каждый запуск.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/salon-payment-tinkoff-wizard" });
  const spec = createSalonPaymentTinkoffSpec(randomUUID());
  const created = await createDemoService(client, spec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Мастер записи: стрижка → Анна → первый слот → Tinkoff → email клиента; останавливаемся на ReadyToCreate.
    const { session: ready } = await advanceViaWizardToCreate(client, created, salonPaymentTinkoffBookingPlan);

    // Запас на расхождение часов клиента и сервера в фильтре lmFrom.
    const since = new Date(Date.now() - 10 * 60 * 1000);

    // 1. Email клиента есть, терминал намеренно невалидный: Tinkoff Init отвечает 501, сервер сводит его к
    //    PAYMENT_PROVIDER_MISCONFIGURED, SDK бросает типизированный отказ оплаты. Хост решает по effect CreateOrder:
    //    NotApplied — заказа нет, можно предложить другой способ оплаты; Unknown (сервер не подтвердил удаление
    //    заказа) — «проверьте свои записи», а не повтор create. Здесь ожидается NotApplied.
    const scenario1 = "намеренно невалидный терминал";
    const providerError = await expectCreateRejected(client, ready, caseIds, scenario1);
    if (
      !(providerError instanceof TorrowSdkError) ||
      providerError.detail?.domain !== TorrowSdkErrorDomain.PaymentProvider ||
      providerError.detail.reason !== PaymentProviderErrorReason.ProviderMisconfigured ||
      providerError.detail.providerCode !== TINKOFF_TERMINAL_NOT_FOUND ||
      providerError.detail.providerType !== PaymentProviderType.Tinkoff ||
      providerError.category !== TorrowSdkErrorCategory.InvalidState ||
      providerError.http?.apiErrorName !== ApiErrorName.PaymentProviderMisconfigured ||
      !providerError.publicMessage ||
      providerError.getEffectState(PaymentProviderEffectStep.CreateOrder) !== TorrowSdkEffectState.NotApplied
    ) {
      throw serverChanged(
        `${scenario1}: ожидался ${ApiErrorName.PaymentProviderMisconfigured} → PaymentProvider/ProviderMisconfigured/` +
          `${TINKOFF_TERMINAL_NOT_FOUND}/Tinkoff/InvalidState с publicMessage и CreateOrder: NotApplied, ` +
          `получено ${describeError(providerError)}.`,
      );
    }
    console.log(JSON.stringify({ scenario: scenario1, rejection: JSON.parse(describeError(providerError)) }));
    await expectNoOrder(client, created, since, caseIds, scenario1);

    // С рабочим терминалом (проверено вручную 2026-11-21; реквизиты в репозиторий не попадают) здесь был бы успех:
    // - `client.bookings.create(ready)` → `session.caseId`, затем `bookings.next` → PaymentRequired;
    // - владелец услуги читает билет через `client.cases.getConsumerTicket(caseId)` (участники кейса), а не через
    //   `personalInfo` в `cases.get` — там билета покупателя нет;
    // - билет `state === TicketState.Waiting` и `paymentUrl` — ссылка оплаты Tinkoff; после оплаты — `TicketState.Paid`.

    // 2. Клиент не указал ни email, ни телефон: SDK не отправляет заказ, провайдеру не из чего выписать чек.
    // Мастер записи такую session не доводит до ReadyToCreate (шаг Consumer требует контакт), поэтому session
    // собирается из готовой: та же запись, но без полей клиента — как у приложения, пропустившего шаг Consumer.
    const scenario2 = "клиент без email и телефона";
    const withoutContact: BookingWizardSession = {
      ...ready,
      selection: { ...ready.selection, consumer: { ...ready.selection.consumer, consumerInformation: { fields: [] } } },
    };
    const contactError = await expectCreateRejected(client, withoutContact, caseIds, scenario2);

    // Нет `http` — ответа сервера не было: отказ сформирован SDK до запроса.
    if (
      !(contactError instanceof TorrowSdkError) ||
      contactError.category !== TorrowSdkErrorCategory.InvalidInput ||
      contactError.http !== undefined
    ) {
      throw serverChanged(
        `${scenario2}: ожидался отказ SDK InvalidInput до HTTP, получено ${describeError(contactError)}.`,
      );
    }
    console.log(JSON.stringify({ scenario: scenario2, rejection: { category: contactError.category, http: false } }));
    await expectNoOrder(client, created, since, caseIds, scenario2);

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId }));
  } finally {
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("booking via-wizard salon-payment-tinkoff — FAILED");
  console.error(error);
  process.exit(1);
});
