/**
 * Гость без входа записывается на платную услугу и оплачивает заказ — как в приложении Torrow.
 * 1. `bookings.create` отдаёт гостю токен заказа (`session.consumerSecurityToken`) и id его участника
 *    (`session.consumerCaseParticipantId`); `bookings.next` после создания — `PaymentRequired` со ссылкой оплаты:
 *    билет гость читает по своему участнику с токеном (`GET /cases/{id}/caseparticipants/{pid}?securityToken=…`).
 * 2. Токен и участник уходят клиенту в ссылке открытия заказа (`buildOrderOpenUrl`): по ней гость позже открывает
 *    заказ в веб-приложении и оплачивает его (`goToPayment=1` — сразу к оплате).
 * 3. Позже, без сессии мастера: другой гостевой клиент по данным ссылки читает заказ одним вызовом
 *    (`bookings.getOrder`) и получает ту же ссылку оплаты и признак отмены. Без токена участник гостю недоступен
 *    (`AccessDenied`).
 * 4. Гость отменяет запись (`bookings.cancel`) с сессией из результата `getOrder`: гость — единственный клиент
 *    своего заказа, сервер даёт ему право отменить заказ целиком (`CaseCancel`), и заказ становится `Canceled`.
 * 5. Отменённый заказ оплачивать нечего: `getOrder` отдаёт `pendingPayment: None` и не отдаёт ссылку оплаты.
 * Когда нужны токен и id участника — JSDoc полей сессии `consumerSecurityToken` / `consumerCaseParticipantId`.
 * Способ оплаты — `CustomLink` (постоянная ссылка, без реального списания).
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/guest-payment.ts
 */
import { strict as assert } from "node:assert";
import {
  BookingWizardStatus,
  BookingWizardStepKind,
  buildOrderOpenUrl,
  CaseState,
  OrderCancelScope,
  PaymentProviderType,
  PendingPayment,
  PublicityType,
  ServiceType,
  TicketState,
  TorrowClient,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  UsageType,
  type PaymentProperties,
} from "@torrow/sdk-client";
import {
  createDemoService,
  deleteDemoService,
  DemoBookingTimePick,
  type DemoBookingPlan,
  type DemoServiceSpec,
} from "../../_shared/demo-service.js";
import { bookViaWizard, DemoBookingCaller } from "../../_shared/book-via-wizard.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS, EXAMPLE_CLIENT_FIELD_VALUES } from "../../_shared/service-client-fields.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

/** Постоянная ссылка оплаты способа `CustomLink`: сервер кладёт её в билет гостя. */
const PAY_URL = "https://example.com/pay";

/** Параметры способа оплаты CustomLink; серверный subtype (`discriminator`) SDK подставляет по провайдеру. */
interface CustomLinkPaymentParametersWire {
  /** Ссылка, по которой клиент платит. */
  url: string;
  /** Текст об оплате. */
  text: string;
}

const parameters: CustomLinkPaymentParametersWire = { url: PAY_URL, text: "Оплата по ссылке" };
const paymentProperties: PaymentProperties = {
  paymentProviderType: PaymentProviderType.CustomLink,
  parameters,
  numeratorId: null,
  waitForConfirmation: false,
};

const spec: DemoServiceSpec = {
  id: "guest-payment",
  story: "Гость записывается к мастеру и оплачивает заказ по ссылке.",
  serviceName: "SDK оплата гостем",
  serviceType: ServiceType.RegisterOnTime,
  defaultDuration: 1800,
  groups: [
    { key: "master", name: "Мастер", usageType: UsageType.Rent, minResources: 1, maxResources: 1 },
    { key: "payment", name: "Оплата", usageType: UsageType.Payment },
  ],
  resources: [
    { key: "anna", groupKey: "master", name: "Анна", totalAmount: 1, price: 500 },
    { key: "link", groupKey: "payment", name: "Оплата по ссылке", paymentProperties },
  ],
  wizardSteps: [
    { kind: BookingWizardStepKind.Resource, groupKey: "master" },
    { kind: BookingWizardStepKind.Time },
    { kind: BookingWizardStepKind.Payment },
  ],
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

const plan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "master", resourceKey: "anna" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
  { kind: BookingWizardStepKind.Payment, resourceKey: "link" },
  { kind: BookingWizardStepKind.Consumer, fields: [...EXAMPLE_CLIENT_FIELD_VALUES] },
];

async function main(): Promise<void> {
  const { client: owner } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/guest-payment" });
  const created = await createDemoService(owner, spec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Гостю запись доступна на публичной услуге с публичными ресурсами.
    await owner.services.updatePublicity(created.serviceId, PublicityType.PublicAvailable);
    for (const resource of created.resources.values()) {
      await owner.resources.updatePublicity(resource.item.id!, PublicityType.PublicAvailable);
    }

    // 1. Гость записывается: create отдаёт токен и участника, next после создания — оплата со ссылкой.
    const guest = new TorrowClient({});
    const booked = await bookViaWizard(guest, created, plan, { caller: DemoBookingCaller.Guest });
    const { caseId, consumerSecurityToken, consumerCaseParticipantId } = booked.session;
    caseIds.push(caseId!);
    assert.ok(consumerSecurityToken && consumerCaseParticipantId, "create отдал гостю токен и участника");
    const { step } = await guest.bookings.next(booked.session);
    assert.equal(step.status, BookingWizardStatus.PaymentRequired, "гостю нужна оплата");
    if (step.status !== BookingWizardStatus.PaymentRequired) {
      return;
    }
    assert.equal(step.detail.ticketState, TicketState.Waiting, "билет ждёт оплаты");
    assert.equal(step.detail.paymentUrl, PAY_URL, "ссылка оплаты из билета гостя");
    assert.equal(step.detail.paymentResource?.paymentProperties?.paymentProviderType, PaymentProviderType.CustomLink);
    console.log("гость: после create — PaymentRequired, билет Waiting, ссылка оплаты есть — OK");

    // 2. Ссылка открытия заказа для клиента: страница заказа с участником и токеном (токен — секрет гостя).
    const openUrl = buildOrderOpenUrl({
      caseId: caseId!,
      consumerCaseParticipantId,
      consumerSecurityToken,
      goToPayment: true,
    });
    assert.ok(openUrl.startsWith(`https://torrow.net/app/tabs/tab-search/case;id=${caseId}?`), "страница заказа");
    console.log("ссылка открытия заказа собрана (токен в лог не выводится) — OK");

    // 3. Позже, без сессии мастера: клиент по ссылке — только caseId, участник и токен из неё; заказ, услуга, оплата и
    //    что можно сделать с заказом — одним вызовом.
    const link = new URL(openUrl);
    const later = new TorrowClient({});
    const order = await later.bookings.getOrder({
      caseId: caseId!,
      consumerSecurityToken: link.searchParams.get("securityToken"),
      consumerCaseParticipantId: link.searchParams.get("caseParticipantId"),
    });
    assert.equal(order.detail.paymentUrl, PAY_URL, "по данным ссылки — та же ссылка оплаты");
    assert.equal(order.detail.pendingPayment, PendingPayment.Online, "ждём онлайн-оплату");
    assert.equal(order.detail.cancelScope, OrderCancelScope.WholeOrder, "гость может отменить свой заказ целиком");
    console.log("по ссылке: bookings.getOrder — ссылка оплаты, ждём оплату, отмена доступна — OK");

    // Без токена участник гостю недоступен: токен — единственный ключ гостя к заказу.
    try {
      await later.cases.getCaseParticipant(caseId!, consumerCaseParticipantId);
      throw new Error("без токена ожидался отказ");
    } catch (error) {
      assert.ok(
        error instanceof TorrowSdkError && error.category === TorrowSdkErrorCategory.AccessDenied,
        String(error),
      );
    }
    console.log("без токена: участник гостя недоступен (AccessDenied) — OK");

    // 4. Гость по ссылке отменяет запись сессией из getOrder: он единственный клиент своего заказа, поэтому
    //    `bookings.cancel` отменяет заказ целиком (`cancelScope: wholeOrder`).
    const { caseItem: canceled } = await later.bookings.cancel(order.session, { userMessage: "Планы изменились" });
    assert.equal(canceled.caseState, CaseState.Canceled, "заказ отменён");
    console.log("гость: отмена заказа целиком — заказ Canceled — OK");

    // 5. Отменённый заказ оплачивать нечего: `pendingPayment` — `None`, ссылки оплаты нет, хотя в билете она осталась.
    const afterCancel = await later.bookings.getOrder(order.session);
    assert.equal(afterCancel.detail.pendingPayment, PendingPayment.None, "после отмены оплату не предлагаем");
    assert.equal(afterCancel.detail.paymentUrl, undefined, "у отменённого заказа ссылки оплаты нет");
    console.log("после отмены: bookings.getOrder — оплата не ожидается, ссылки нет — OK");

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    // Очистка всех сущностей, созданных сценарием: заказ, ресурсы и услуга.
    await deleteDemoService(owner, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("bookings guest-payment-via-wizard — FAILED");
  console.error(error);
  process.exit(1);
});
