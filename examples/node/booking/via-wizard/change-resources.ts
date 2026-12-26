/**
 * Смена ресурсов созданного заказа: bookings.changeOrder с resourceGroups, как «Изменить» на «Деталях заказа».
 * Признак `resourcesChangeAllowed` совпадает с операцией `UpdateOrder` в правах на заказ (не с ролью): без неё — отказ
 * мастера до записи. Администратор видит в кандидатах ресурс своего заказа, меняет ресурс на свободный и получает отказ
 * `ResourceUnavailable` на ресурс, занятый другим заказом в это время. Перенос со сменой ресурса (`timePeriod` и
 * `resourceGroups` вместе): время, где Анна занята, а Иван свободен, хост находит `listSlots` с `resourceGroups` и
 * переносит заказ одной записью.
 *
 * Без второго пользователя (`TORROW_PEER_*`, examples/README.md) первым заказчиком выступает только гость.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/change-resources.ts
 */
import { strict as assert } from "node:assert";
import {
  BookingSlotsLayoutKind,
  BookingWizardErrorReason,
  BookingWizardStatus,
  BookingWizardStepKind,
  OperationType,
  PublicityType,
  ServiceType,
  TorrowClient,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  UsageType,
  type BookingSlotsLayout,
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

/** Два мастера ёмкостью 1: занятость каждого видна по заказам. */
const spec: DemoServiceSpec = {
  id: "change-resources",
  story: "Запись к мастеру и смена мастера в созданном заказе.",
  serviceName: "SDK смена ресурсов заказа",
  serviceType: ServiceType.RegisterOnTime,
  defaultDuration: 1800,
  groups: [{ key: "master", name: "Мастер", usageType: UsageType.Rent, minResources: 1, maxResources: 1 }],
  resources: [
    { key: "anna", groupKey: "master", name: "Анна", totalAmount: 1, price: 500 },
    { key: "ivan", groupKey: "master", name: "Иван", totalAmount: 1, price: 700 },
  ],
  wizardSteps: [{ kind: BookingWizardStepKind.Resource, groupKey: "master" }, { kind: BookingWizardStepKind.Time }],
};

const planWith = (resourceKey: string): DemoBookingPlan => [
  { kind: BookingWizardStepKind.Resource, groupKey: "master", resourceKey },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];

/** Участник сценария: его клиент SDK и сессия созданного заказа. */
interface Actor {
  name: string;
  client: TorrowClient;
  session: BookingWizardSession;
}

/** Отказ мастера записи с ожидаемой категорией и причиной; иначе — ошибка примера. */
async function expectRefusal(
  action: Promise<unknown>,
  category: TorrowSdkErrorCategory,
  reason: BookingWizardErrorReason,
  label: string,
): Promise<void> {
  try {
    await action;
  } catch (error) {
    if (error instanceof TorrowSdkError && error.category === category && error.detail?.reason === reason) {
      console.log(`${label}: ${category} ${reason} — OK`);

      return;
    }
    throw error;
  }
  throw new Error(`${label}: ожидался отказ ${reason}`);
}

/** Ресурсы группы в заказе, как их видит владелец услуги. */
async function orderResourceIds(owner: TorrowClient, caseId: string): Promise<string[]> {
  return ((await owner.cases.get(caseId)).bookingResourceList ?? []).map((row) => row.id ?? "");
}

async function main(): Promise<void> {
  const { client: owner } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/change-resources" });
  const peer = (await openPeerExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/change-resources-peer" }))
    ?.client;
  const guest = new TorrowClient({});
  const created = await createDemoService(owner, spec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    const groupId = created.groupIds.get("master")!;
    const annaId = created.resources.get("anna")!.item.id!;
    const ivanId = created.resources.get("ivan")!.item.id!;
    await owner.services.updatePublicity(created.serviceId, PublicityType.PublicAvailable);
    await owner.resources.updatePublicity(annaId, PublicityType.PublicAvailable);
    await owner.resources.updatePublicity(ivanId, PublicityType.PublicAvailable);

    // Слоты Анны: заказы участников — на разное время.
    const probe = await owner.bookings.start({ serviceId: created.serviceId });
    const withAnna = await owner.bookings.next(probe.session, {
      kind: BookingWizardStepKind.Resource,
      resourceGroupId: groupId,
      resources: [{ resourceId: annaId }],
    });
    const layout = await owner.bookings.listSlots(withAnna.session, {
      searchPeriod: { from: created.window.scheduleBeginning, to: created.window.scheduleEnding },
      layout: BookingSlotsLayoutKind.Flat,
    });
    const slots = layout.layout === BookingSlotsLayoutKind.Flat ? layout.slots : [];
    assert.ok(slots.length >= 6, "нужно не меньше шести свободных слотов");

    // Заказы к Анне: заказчик (если настроен) и гость — слоты 0 и 1, администратор — следующий слот.
    const participants: Array<{ name: string; client: TorrowClient; caller: DemoBookingCaller }> = [
      ...(peer ? [{ name: "заказчик", client: peer, caller: DemoBookingCaller.User }] : []),
      { name: "гость", client: guest, caller: DemoBookingCaller.Guest },
      { name: "администратор", client: owner, caller: DemoBookingCaller.Owner },
    ];
    const actors: Actor[] = [];
    for (const [index, participant] of participants.entries()) {
      const booked = await bookViaWizard(participant.client, created, planWith("anna"), {
        timePeriod: slots[index]!,
        caller: participant.caller,
      });
      caseIds.push(booked.session.caseId!);
      actors.push({ name: participant.name, client: participant.client, session: booked.session });
    }
    const admin = actors[actors.length - 1]!;

    // Признак совпадает с операцией UpdateOrder в правах на свой заказ — у каждого, без опоры на роль.
    for (const actor of actors) {
      const { step } = await actor.client.bookings.next(actor.session);
      if (step.status !== BookingWizardStatus.Completed && step.status !== BookingWizardStatus.PaymentRequired) {
        throw new Error(`${actor.name}: после создания заказа ожидался Completed или PaymentRequired`);
      }
      const token = actor.session.consumerSecurityToken;
      const own = await actor.client.cases.get(actor.session.caseId!, token ? { securityToken: token } : undefined);
      const hasUpdateOrder = own.personalInfo?.operationList?.includes(OperationType.UpdateOrder) === true;
      assert.equal(step.detail.resourcesChangeAllowed, hasUpdateOrder, `${actor.name}: признак = операция UpdateOrder`);
      console.log(
        `${actor.name}: resourcesChangeAllowed=${String(hasUpdateOrder)} — как UpdateOrder в правах на заказ`,
      );
      if (!hasUpdateOrder) {
        await expectRefusal(
          actor.client.bookings.changeOrder(actor.session, {
            resourceGroups: [{ resourceGroupId: groupId, resources: [{ resourceId: ivanId }] }],
          }),
          TorrowSdkErrorCategory.InvalidState,
          BookingWizardErrorReason.ResourcesChangeNotAllowed,
          `${actor.name}: смена ресурса без права`,
        );
      }
    }

    // Кандидаты заказа администратора: ресурс самого заказа виден (заказ не считается занятостью).
    const candidates = await owner.bookings.listResources(admin.session, { resourceGroupId: groupId });
    const candidateIds = candidates.items.map((row) => row.itemObject?.id);
    assert.ok(candidateIds.includes(annaId), "ресурс заказа — среди кандидатов");
    assert.ok(candidateIds.includes(ivanId), "свободный Иван — среди кандидатов");

    // Смена Анны на свободного Ивана проходит; состав видно в заказе.
    const changed = await owner.bookings.changeOrder(admin.session, {
      resourceGroups: [{ resourceGroupId: groupId, resources: [{ resourceId: ivanId }] }],
    });
    admin.session = changed.session;
    assert.deepEqual(await orderResourceIds(owner, admin.session.caseId!), [ivanId], "в заказе — Иван");
    console.log("администратор: смена на свободный ресурс — OK");

    // Второй заказ администратора — к Ивану в слот первого участника, где Анна занята: смена на Анну — отказ.
    const blocker = await bookViaWizard(owner, created, planWith("ivan"), { timePeriod: slots[0]! });
    caseIds.push(blocker.session.caseId!);
    await expectRefusal(
      owner.bookings.changeOrder(blocker.session, {
        resourceGroups: [{ resourceGroupId: groupId, resources: [{ resourceId: annaId }] }],
      }),
      TorrowSdkErrorCategory.Conflict,
      BookingWizardErrorReason.ResourceUnavailable,
      "администратор: смена на ресурс, занятый другим заказом",
    );
    assert.deepEqual(await orderResourceIds(owner, blocker.session.caseId!), [ivanId], "заказ не изменился");

    // Перенос со сменой ресурса: заказ C к Анне в слоте 4; в слоте 5 Анна занята заказом D, Иван свободен.
    const moving = await bookViaWizard(owner, created, planWith("anna"), { timePeriod: slots[4]! });
    const annaBusy = await bookViaWizard(owner, created, planWith("anna"), { timePeriod: slots[5]! });
    caseIds.push(moving.session.caseId!, annaBusy.session.caseId!);
    const target = slots[5]!;
    const around = {
      from: new Date(target.from.getTime() - 60 * 60 * 1000),
      to: new Date(target.to.getTime() + 60 * 60 * 1000),
    };
    const startsAtTarget = (layout: BookingSlotsLayout) =>
      (layout.layout === BookingSlotsLayoutKind.Flat ? layout.slots : []).some(
        (slot) => slot.from.getTime() === target.from.getTime(),
      );
    const withIvan = [{ resourceGroupId: groupId, resources: [{ resourceId: ivanId }] }];
    const forAnna = await owner.bookings.listSlots(moving.session, {
      searchPeriod: around,
      layout: BookingSlotsLayoutKind.Flat,
    });
    const forIvan = await owner.bookings.listSlots(moving.session, {
      searchPeriod: around,
      layout: BookingSlotsLayoutKind.Flat,
      resourceGroups: withIvan,
    });
    assert.equal(startsAtTarget(forAnna), false, "с Анной это время занято");
    assert.equal(startsAtTarget(forIvan), true, "с Иваном это время свободно");

    // У кого нет UpdateOrder (заказчик, гость), перенос со сменой ресурса — отказ до записи.
    for (const actor of actors.filter((entry) => entry !== admin)) {
      await expectRefusal(
        actor.client.bookings.changeOrder(actor.session, { timePeriod: target, resourceGroups: withIvan }),
        TorrowSdkErrorCategory.InvalidState,
        BookingWizardErrorReason.ResourcesChangeNotAllowed,
        `${actor.name}: перенос со сменой ресурса без права`,
      );
    }

    // Администратор переносит одной записью: в заказе новое время и Иван.
    const moved = await owner.bookings.changeOrder(moving.session, {
      timePeriod: target,
      resourceGroups: withIvan,
    });
    const movedOrder = await owner.cases.get(moving.session.caseId!);
    assert.equal(movedOrder.beginDate?.getTime(), target.from.getTime(), "заказ перенесён");
    assert.deepEqual(await orderResourceIds(owner, moving.session.caseId!), [ivanId], "в заказе — Иван");
    assert.equal(moved.session.selection.timePeriod?.from.getTime(), target.from.getTime(), "время в выборе сессии");
    console.log("администратор: перенос со сменой ресурса одной записью — OK");

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    // Очистка всех сущностей, созданных сценарием: заказы, ресурсы и услуга.
    await deleteDemoService(owner, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("bookings change-resources-via-wizard — FAILED");
  console.error(error);
  process.exit(1);
});
