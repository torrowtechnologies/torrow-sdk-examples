/**
 * Запрет переноса настройкой услуги `disableUpdateOrderTimeBeforeMinutes` (тег `<minutes>:DisableUpdateOrderTime`):
 * где он действует и где нет. Мастер записи запрещает перенос тем, у кого нет полного права на заказ (`UpdateOrder`),
 * как приложение; администратор переносит. Сервер настройку не проверяет: прямой `services.updateOrderInfo` заказчика
 * в запрещённом окне проходит. Тег, записанный в обход SDK с нечисловым хвостом (`<N>abc:…`), разборщик SDK пропускает;
 * других тегов настройки нет — настройки нет и перенос разрешён, а приложение (`parseInt`) читает такой тег как N и
 * запрещает.
 * Имя настройки в теге SDK сравнивает без учёта регистра: `<N>:disableupdateordertime` — та же настройка.
 *
 * Без второго пользователя (`TORROW_PEER_*`, examples/README.md) заказчиком выступает гость.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/reschedule-deadline-tag.ts
 */
import { strict as assert } from "node:assert";
import {
  BehaviorSettingsProblemCode,
  BookingWizardErrorReason,
  BookingWizardStatus,
  BookingWizardStepKind,
  PublicityType,
  ServiceType,
  TorrowClient,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  UsageType,
  type BookingWizardSession,
} from "@torrow/sdk-client";
import {
  createDemoService,
  deleteDemoService,
  DemoBookingTimePick,
  type DemoBookingPlan,
  type DemoServiceSpec,
} from "../../_shared/demo-service.js";
import { bookViaWizard, DemoBookingCaller, pickLaterRescheduleSlot } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession, openPeerExampleAuthSession } from "../../_shared/session-otp-chain.js";

/** Неделя в минутах: заказы примера — в ближайшие дни, значит, перенос под запретом. */
const WEEK_MINUTES = 7 * 24 * 60;

const spec: DemoServiceSpec = {
  id: "reschedule-deadline-tag",
  story: "Запись к мастеру с запретом переноса за неделю до начала.",
  serviceName: "SDK запрет переноса",
  serviceType: ServiceType.RegisterOnTime,
  defaultDuration: 1800,
  groups: [{ key: "master", name: "Мастер", usageType: UsageType.Rent, minResources: 1, maxResources: 1 }],
  resources: [{ key: "anna", groupKey: "master", name: "Анна", totalAmount: 3, price: 500 }],
  wizardSteps: [{ kind: BookingWizardStepKind.Resource, groupKey: "master" }, { kind: BookingWizardStepKind.Time }],
};

const plan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "master", resourceKey: "anna" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];

/**
 * Признак `rescheduleAllowed` по свежей услуге: правила берут услугу из снимка сессии, поэтому после смены настроек
 * сессия передаётся без `service`.
 */
async function rescheduleAllowed(client: TorrowClient, session: BookingWizardSession): Promise<boolean> {
  const { step } = await client.bookings.next({ ...session, service: undefined });
  if (step.status !== BookingWizardStatus.Completed && step.status !== BookingWizardStatus.PaymentRequired) {
    throw new Error("после создания заказа ожидался Completed или PaymentRequired");
  }

  return step.detail.rescheduleAllowed;
}

async function main(): Promise<void> {
  const { client: owner } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/deadline-tag" });
  const peer = (await openPeerExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/deadline-tag-peer" }))?.client;
  const customer = peer ?? new TorrowClient({});
  const caller = peer ? DemoBookingCaller.User : DemoBookingCaller.Guest;
  const created = await createDemoService(owner, spec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    const serviceId = created.serviceId;
    await owner.services.updatePublicity(serviceId, PublicityType.PublicAvailable);
    await owner.resources.updatePublicity(created.resources.get("anna")!.item.id!, PublicityType.PublicAvailable);

    // Заказы заказчика и администратора; запрет — за неделю до начала.
    const customerBooked = await bookViaWizard(customer, created, plan, { caller });
    const adminBooked = await bookViaWizard(owner, created, plan);
    caseIds.push(customerBooked.session.caseId!, adminBooked.session.caseId!);
    await owner.services.patchBehaviorSettings(serviceId, { disableUpdateOrderTimeBeforeMinutes: WEEK_MINUTES });
    const customerSession: BookingWizardSession = { ...customerBooked.session, service: undefined };

    // 1. SDK: заказчику перенос запрещён, администратор (UpdateOrder — полное право) переносит.
    assert.equal(await rescheduleAllowed(customer, customerSession), false, "заказчик: перенос запрещён");
    const target = await pickLaterRescheduleSlot(customer, customerSession);
    try {
      await customer.bookings.changeOrder(customerSession, { timePeriod: target });
      throw new Error("заказчик: ожидался отказ RescheduleNotAllowed");
    } catch (error) {
      assert.ok(
        error instanceof TorrowSdkError &&
          error.category === TorrowSdkErrorCategory.InvalidState &&
          error.detail?.reason === BookingWizardErrorReason.RescheduleNotAllowed,
        String(error),
      );
    }
    console.log("заказчик: перенос под запретом — RescheduleNotAllowed до записи — OK");
    const adminSession: BookingWizardSession = { ...adminBooked.session, service: undefined };
    assert.equal(await rescheduleAllowed(owner, adminSession), true, "администратор: перенос разрешён");
    const adminTarget = await pickLaterRescheduleSlot(owner, adminSession);
    await owner.bookings.changeOrder(adminSession, { timePeriod: adminTarget });
    console.log("администратор: перенос под запретом — OK (полное право)");

    // 2. Сервер настройку не проверяет: прямой updateOrderInfo заказчика переносит заказ.
    const customerCaseId = customerBooked.session.caseId!;
    const token = customerBooked.session.consumerSecurityToken;
    await customer.services.updateOrderInfo(serviceId, {
      caseId: customerCaseId,
      orderInfo: { timePeriod: target },
      ...(peer || !token ? {} : { securityToken: token }),
    });
    const moved = await owner.cases.get(customerCaseId);
    assert.equal(moved.beginDate?.getTime(), target.from.getTime(), "сервер принял перенос под запретом");
    console.log(
      "сервер: прямой services.updateOrderInfo под запретом проходит — запрет действует только в SDK и приложении Torrow",
    );

    // 3. Разбор тега: тег с нечисловым хвостом, записанный в обход SDK. SDK его не принимает (problems, настройки
    //    нет) — перенос разрешён; приложение читает parseInt(…) = N и перенос запретило бы.
    const current = await owner.services.get(serviceId);
    const ordinary = (current.tags ?? []).filter((tag) => !tag.endsWith(":DisableUpdateOrderTime"));
    await owner.raw.put("/api/v1/services/{torrowId}/tags", {
      path: { torrowId: serviceId },
      query: { versionToCheck: current.meta?.version ?? undefined },
      body: [...ordinary, `${WEEK_MINUTES}abc:DisableUpdateOrderTime`],
    });
    const parsed = await owner.services.getBehaviorSettings(serviceId);
    assert.equal(parsed.settings.disableUpdateOrderTimeBeforeMinutes, undefined, "SDK не принял испорченный тег");
    assert.ok(
      parsed.problems.some(
        (problem) =>
          problem.path === "disableUpdateOrderTimeBeforeMinutes" &&
          problem.code === BehaviorSettingsProblemCode.InvalidValue,
      ),
      "испорченный тег описан в problems",
    );
    assert.equal(
      await rescheduleAllowed(customer, customerSession),
      true,
      "SDK разрешает перенос при испорченном теге (приложение запретило бы)",
    );
    console.log(
      "разбор тега: «Nabc» — SDK: настройки нет, перенос разрешён; приложение: parseInt = N, запрет — расхождение",
    );

    // 4. Суффикс тега SDK сравнивает без учёта регистра: `<N>:disableupdateordertime` — та же настройка, перенос
    //    заказчику снова запрещён (приложение сравнивает с учётом регистра и такой тег не видит).
    const broken = await owner.services.get(serviceId);
    await owner.raw.put("/api/v1/services/{torrowId}/tags", {
      path: { torrowId: serviceId },
      query: { versionToCheck: broken.meta?.version ?? undefined },
      body: [...ordinary, `${WEEK_MINUTES}:disableupdateordertime`],
    });
    const lower = await owner.services.getBehaviorSettings(serviceId);
    assert.equal(lower.settings.disableUpdateOrderTimeBeforeMinutes, WEEK_MINUTES, "тег в нижнем регистре прочитан");
    assert.equal(await rescheduleAllowed(customer, customerSession), false, "заказчик: перенос снова запрещён");
    console.log("разбор тега: суффикс в нижнем регистре — настройка прочитана, перенос запрещён");

    console.log(JSON.stringify({ result: "OK", serviceId, caseIds }));
  } finally {
    // Очистка всех сущностей, созданных сценарием: заказы, ресурсы и услуга.
    await deleteDemoService(owner, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("bookings reschedule-deadline-tag-via-wizard — FAILED");
  console.error(error);
  process.exit(1);
});
