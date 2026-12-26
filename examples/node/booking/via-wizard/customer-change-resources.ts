/**
 * Может ли заказчик сменить ресурсы своего заказа (bookings.changeOrder с resourceGroups): сейчас — нет.
 * Право мастер берёт только из операций заказа: у заказчика и гостя нет `UpdateOrder` — отказ до записи. Роль и Bearer
 * SDK не проверяет, остальное решает сервер: прямой `services.updateOrder` заказчика — `AccessDenied`; токен владельца
 * с `UpdateOrder` гостю даёт операцию в списке, мастер отправляет запрос, а сервер без Bearer отвечает 401; заказчику с
 * Bearer сервер отвечает 200 и состав не меняет (исключение сервера по роли). Пример фиксирует текущее поведение
 * сервера: смена ресурсов заказчиком требует доработки сервера, после неё SDK заработает без изменений.
 *
 * Без второго пользователя (`TORROW_PEER_*`, examples/README.md) сценарии заказчика пропускаются.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/customer-change-resources.ts
 */
import { strict as assert } from "node:assert";
import {
  BookingWizardErrorReason,
  BookingWizardStatus,
  BookingWizardStepKind,
  OperationType,
  ParticipantType,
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
import { bookViaWizard, DemoBookingCaller } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession, openPeerExampleAuthSession } from "../../_shared/session-otp-chain.js";

/** Два мастера: заказ к Анне, смена на Ивана. */
const spec: DemoServiceSpec = {
  id: "customer-change-resources",
  story: "Заказчик пробует сменить мастера в своём заказе.",
  serviceName: "SDK смена ресурсов заказчиком",
  serviceType: ServiceType.RegisterOnTime,
  defaultDuration: 1800,
  groups: [{ key: "master", name: "Мастер", usageType: UsageType.Rent, minResources: 1, maxResources: 1 }],
  resources: [
    { key: "anna", groupKey: "master", name: "Анна", totalAmount: 1, price: 500 },
    { key: "ivan", groupKey: "master", name: "Иван", totalAmount: 1, price: 700 },
  ],
  wizardSteps: [{ kind: BookingWizardStepKind.Resource, groupKey: "master" }, { kind: BookingWizardStepKind.Time }],
};

const plan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "master", resourceKey: "anna" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];

/** Отказ с ожидаемой категорией (и причиной мастера, если задана); иначе — ошибка примера. */
async function expectRefusal(
  action: Promise<unknown>,
  category: TorrowSdkErrorCategory,
  reason: BookingWizardErrorReason | undefined,
  label: string,
): Promise<void> {
  try {
    await action;
  } catch (error) {
    if (
      error instanceof TorrowSdkError &&
      error.category === category &&
      (reason === undefined || error.detail?.reason === reason)
    ) {
      console.log(`${label}: ${category}${reason ? ` ${reason}` : ""} — OK`);

      return;
    }
    throw error;
  }
  throw new Error(`${label}: ожидался отказ ${category}`);
}

/** Признак `resourcesChangeAllowed` шага после создания заказа. */
async function resourcesChangeAllowed(client: TorrowClient, session: BookingWizardSession): Promise<boolean> {
  const { step } = await client.bookings.next(session);
  if (step.status !== BookingWizardStatus.Completed && step.status !== BookingWizardStatus.PaymentRequired) {
    throw new Error("после создания заказа ожидался Completed или PaymentRequired");
  }

  return step.detail.resourcesChangeAllowed;
}

async function main(): Promise<void> {
  const { client: owner } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/customer-change" });
  const peer = (await openPeerExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/customer-change-peer" }))?.client;
  const guest = new TorrowClient({});
  const created = await createDemoService(owner, spec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    const serviceId = created.serviceId;
    const groupId = created.groupIds.get("master")!;
    const annaId = created.resources.get("anna")!.item.id!;
    const ivanId = created.resources.get("ivan")!.item.id!;
    await owner.services.updatePublicity(serviceId, PublicityType.PublicAvailable);
    await owner.resources.updatePublicity(annaId, PublicityType.PublicAvailable);
    await owner.resources.updatePublicity(ivanId, PublicityType.PublicAvailable);
    const toIvan = [{ resourceGroupId: groupId, resources: [{ resourceId: ivanId }] }];
    const ids = async (caseId: string) =>
      ((await owner.cases.get(caseId)).bookingResourceList ?? []).map((row) => row.id);

    // 1. Гость: в операциях заказа нет UpdateOrder — признак false и отказ мастера до записи.
    const guestBooked = await bookViaWizard(guest, created, plan, { caller: DemoBookingCaller.Guest });
    caseIds.push(guestBooked.session.caseId!);
    assert.equal(await resourcesChangeAllowed(guest, guestBooked.session), false, "гость: признак false");
    await expectRefusal(
      guest.bookings.changeOrder(guestBooked.session, { resourceGroups: toIvan }),
      TorrowSdkErrorCategory.InvalidState,
      BookingWizardErrorReason.ResourcesChangeNotAllowed,
      "гость: смена ресурсов",
    );

    if (!peer) {
      console.log("второй пользователь не настроен — сценарии заказчика пропущены");
    } else {
      // 2. Заказчик: в операциях заказа нет UpdateOrder — признак false и отказ мастера до записи.
      const booked = await bookViaWizard(peer, created, plan, { caller: DemoBookingCaller.User });
      const caseId = booked.session.caseId!;
      caseIds.push(caseId);
      const own = await peer.cases.get(caseId);
      assert.ok(!own.personalInfo?.operationList?.includes(OperationType.UpdateOrder), "у заказчика нет UpdateOrder");
      assert.equal(await resourcesChangeAllowed(peer, booked.session), false, "заказчик: признак false");
      await expectRefusal(
        peer.bookings.changeOrder(booked.session, { resourceGroups: toIvan }),
        TorrowSdkErrorCategory.InvalidState,
        BookingWizardErrorReason.ResourcesChangeNotAllowed,
        "заказчик: смена ресурсов",
      );

      // Вторая линия: прямой updateOrder заказчика сервер отклоняет.
      const orderInfo = { timePeriod: { from: own.beginDate!, to: own.endDate! } };
      const resourceList = [{ resourceGroupId: groupId, resourceId: ivanId, amount: 1 }];
      await expectRefusal(
        peer.services.updateOrder(serviceId, { caseId, orderInfo, resourceList }),
        TorrowSdkErrorCategory.AccessDenied,
        undefined,
        "заказчик: прямой services.updateOrder",
      );

      // 3. Владелец выдаёт токен заказа с операцией UpdateOrder.
      const { token } = await owner.cases.generateSecurityToken(caseId, {
        participantType: ParticipantType.Reader,
        operationTypeList: [OperationType.UpdateOrderInfo, OperationType.UpdateOrder],
      });
      assert.ok(token, "сервер выдал токен");

      // Гость с этим токеном видит UpdateOrder в операциях — признак true. Роль и Bearer SDK не проверяет: мастер
      // отправляет запрос, и отказ приходит от сервера (без Bearer — 401). После доработки сервера заработает само.
      const tokenSession: BookingWizardSession = { ...booked.session, consumerSecurityToken: token };
      const asTokenGuest = await guest.cases.get(caseId, { securityToken: token });
      assert.ok(
        asTokenGuest.personalInfo?.operationList?.includes(OperationType.UpdateOrder),
        "токен даёт UpdateOrder",
      );
      assert.equal(await resourcesChangeAllowed(guest, tokenSession), true, "гость с токеном: признак true");
      await expectRefusal(
        guest.bookings.changeOrder(tokenSession, { resourceGroups: toIvan }),
        TorrowSdkErrorCategory.AuthenticationRequired,
        undefined,
        "гость с токеном владельца: смена ресурсов — отказ сервера",
      );
      await expectRefusal(
        guest.services.updateOrder(serviceId, { caseId, orderInfo, resourceList, securityToken: token }),
        TorrowSdkErrorCategory.AuthenticationRequired,
        undefined,
        "гость с токеном владельца: прямой services.updateOrder",
      );

      // Заказчик с Bearer и тем же токеном в теле: сервер отвечает 200, но состав не меняет — исключение по роли
      // (состав применяется только регистратору, владельцу или менеджеру заказа). Нужна доработка сервера.
      await peer.services.updateOrder(serviceId, { caseId, orderInfo, resourceList, securityToken: token });
      assert.deepEqual(await ids(caseId), [annaId], "сервер не применил состав заказчика");
      console.log("заказчик с токеном владельца: 200, состав не изменился — ограничение сервера");
    }

    console.log(JSON.stringify({ result: "OK", serviceId, caseIds }));
  } finally {
    // Очистка всех сущностей, созданных сценарием: заказы, ресурсы и услуга.
    await deleteDemoService(owner, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("bookings customer-change-resources-via-wizard — FAILED");
  console.error(error);
  process.exit(1);
});
