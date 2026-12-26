/**
 * Перенос заказа заказчиком, гостем и администратором с контролем занятости (bookings.changeOrder).
 * Все трое переносят свои заказы одним путём приложения (`updateorderinfo`, `timePeriod`), а мастер записи до записи
 * не пускает на занятое время, время вне сетки и другую длительность — администратора тоже.
 * Признак `rescheduleAllowed` шага после создания совпадает с тем, что разрешит метод; запрет переноса настройкой
 * услуги `disableUpdateOrderTimeBeforeMinutes` действует на тех, у кого нет полного права на заказ (`UpdateOrder`).
 *
 * Без второго пользователя (`TORROW_PEER_*`, examples/README.md) сценарий заказчика пропускается.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/reschedule.ts
 */
import { strict as assert } from "node:assert";
import {
  BookingSlotsLayoutKind,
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
import { bookViaWizard, DemoBookingCaller } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession, openPeerExampleAuthSession } from "../../_shared/session-otp-chain.js";

const MINUTE_MS = 60 * 1000;

/** Один мастер ёмкостью 1: занятое другим заказом время сразу видно. */
const spec: DemoServiceSpec = {
  id: "reschedule",
  story: "Запись к единственному мастеру и перенос записи на другое время.",
  serviceName: "SDK перенос записи",
  serviceType: ServiceType.RegisterOnTime,
  defaultDuration: 1800,
  groups: [{ key: "master", name: "Мастер", usageType: UsageType.Rent, minResources: 1, maxResources: 1 }],
  resources: [{ key: "anna", groupKey: "master", name: "Анна", totalAmount: 1, price: 500 }],
  wizardSteps: [{ kind: BookingWizardStepKind.Resource, groupKey: "master" }, { kind: BookingWizardStepKind.Time }],
};

/** Интервал записи. */
interface Period {
  from: Date;
  to: Date;
}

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

/** Признак «можно перенести» шага после создания заказа (`next` без выбора). */
async function rescheduleAllowed(actor: Actor): Promise<boolean> {
  const { step } = await actor.client.bookings.next(actor.session);
  if (step.status !== BookingWizardStatus.Completed && step.status !== BookingWizardStatus.PaymentRequired) {
    throw new Error(`${actor.name}: после создания заказа ожидался Completed или PaymentRequired`);
  }

  return step.detail.rescheduleAllowed;
}

async function main(): Promise<void> {
  // Владелец создаёт услугу; гостю она нужна публичной, как и её мастер.
  const { client: owner } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/reschedule" });
  const peer = (await openPeerExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/reschedule-peer" }))?.client;
  const guest = new TorrowClient({});
  const created = await createDemoService(owner, spec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    const annaId = created.resources.get("anna")!.item.id!;
    await owner.services.updatePublicity(created.serviceId, PublicityType.PublicAvailable);
    await owner.resources.updatePublicity(annaId, PublicityType.PublicAvailable);
    const plan: DemoBookingPlan = [
      { kind: BookingWizardStepKind.Resource, groupKey: "master", resourceKey: "anna" },
      { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
    ];

    // Свободные слоты мастера: по одному на заказ каждого участника и запасные — для переноса.
    const probe = await owner.bookings.start({ serviceId: created.serviceId });
    const withAnna = await owner.bookings.next(probe.session, {
      kind: BookingWizardStepKind.Resource,
      resourceGroupId: created.groupIds.get("master")!,
      resources: [{ resourceId: annaId }],
    });
    const layout = await owner.bookings.listSlots(withAnna.session, {
      searchPeriod: { from: created.window.scheduleBeginning, to: created.window.scheduleEnding },
      layout: BookingSlotsLayoutKind.Flat,
    });
    const slots: Period[] = layout.layout === BookingSlotsLayoutKind.Flat ? layout.slots : [];
    assert.ok(slots.length >= 6, "нужно не меньше шести свободных слотов");

    // Заказы: заказчик — слот 0, гость — 1, администратор — 2; слоты 3–5 свободны для переноса.
    const participants: Array<{ name: string; client: TorrowClient; caller: DemoBookingCaller }> = [
      ...(peer ? [{ name: "заказчик", client: peer, caller: DemoBookingCaller.User }] : []),
      { name: "гость", client: guest, caller: DemoBookingCaller.Guest },
      { name: "администратор", client: owner, caller: DemoBookingCaller.Owner },
    ];
    if (!peer) {
      console.log("второй пользователь не настроен — сценарий заказчика пропущен");
    }
    const actors: Actor[] = [];
    for (const [index, participant] of participants.entries()) {
      const booked = await bookViaWizard(participant.client, created, plan, {
        timePeriod: slots[index]!,
        caller: participant.caller,
      });
      caseIds.push(booked.session.caseId!);
      actors.push({ name: participant.name, client: participant.client, session: booked.session });
    }

    // Перенос разрешён всем трём: у каждого в операциях заказа есть UpdateOrderInfo.
    for (const actor of actors) {
      assert.equal(await rescheduleAllowed(actor), true, `${actor.name}: перенос разрешён`);
    }

    // Занятое время (слот чужого заказа) — отказ мастера до записи у каждого, администратора тоже.
    for (const [index, actor] of actors.entries()) {
      const busy = slots[(index + 1) % actors.length]!;
      await expectRefusal(
        actor.client.bookings.changeOrder(actor.session, { timePeriod: busy }),
        TorrowSdkErrorCategory.Conflict,
        BookingWizardErrorReason.SlotUnavailable,
        `${actor.name}: перенос на занятое время`,
      );
    }

    // Время вне сетки слотов и другая длительность — тоже отказ до записи.
    const first = actors[0]!;
    const free = slots[3]!;
    await expectRefusal(
      first.client.bookings.changeOrder(first.session, {
        timePeriod: {
          from: new Date(free.from.getTime() + 10 * MINUTE_MS),
          to: new Date(free.to.getTime() + 10 * MINUTE_MS),
        },
      }),
      TorrowSdkErrorCategory.Conflict,
      BookingWizardErrorReason.SlotUnavailable,
      `${first.name}: перенос вне сетки слотов`,
    );
    await expectRefusal(
      first.client.bookings.changeOrder(first.session, {
        timePeriod: { from: free.from, to: new Date(free.to.getTime() + 30 * MINUTE_MS) },
      }),
      TorrowSdkErrorCategory.InvalidInput,
      BookingWizardErrorReason.OrderDurationChange,
      `${first.name}: перенос с другой длительностью`,
    );

    // Вторая линия — сервер: прямой updateOrderInfo на занятое время он отклоняет, заказ не меняется.
    const admin = actors[actors.length - 1]!;
    const adminCaseId = admin.session.caseId!;
    const busyForAdmin = slots[0]!;
    try {
      await owner.services.updateOrderInfo(created.serviceId, {
        caseId: adminCaseId,
        orderInfo: { timePeriod: busyForAdmin },
      });
      throw new Error("services.updateOrderInfo на занятое время: ожидался отказ сервера");
    } catch (error) {
      assert.ok(error instanceof TorrowSdkError && error.category === TorrowSdkErrorCategory.Conflict, String(error));
    }
    const unchanged = await owner.cases.get(adminCaseId);
    assert.equal(unchanged.beginDate?.getTime(), slots[actors.length - 1]!.from.getTime(), "заказ не изменился");
    console.log("services.updateOrderInfo на занятое время: Conflict сервера, заказ прежний — OK");

    // Свободный слот — перенос проходит у каждого; итог видит и владелец услуги.
    for (const [index, actor] of actors.entries()) {
      const target = slots[3 + index]!;
      const moved = await actor.client.bookings.changeOrder(actor.session, { timePeriod: target });
      actor.session = moved.session;
      const ownerView = await owner.cases.get(actor.session.caseId!);
      assert.equal(ownerView.beginDate?.getTime(), target.from.getTime(), `${actor.name}: заказ перенесён`);
      console.log(`${actor.name}: перенос на свободный слот — OK`);
    }

    // Запрет переноса настройкой услуги за неделю до начала (тег 10080:DisableUpdateOrderTime): заказы — в ближайшие
    // дни. Без полного права на заказ перенос запрещён, администратор с UpdateOrder переносит.
    await owner.services.patchBehaviorSettings(created.serviceId, { disableUpdateOrderTimeBeforeMinutes: 7 * 24 * 60 });
    for (const [index, actor] of actors.entries()) {
      const target = slots[index]!;

      // Правила берут услугу из снимка сессии: после смены настроек хост передаёт сессию без снимка — мастер перечитает.
      actor.session = { ...actor.session, service: undefined };
      if (actor === admin) {
        assert.equal(await rescheduleAllowed(actor), true, "администратор: перенос разрешён при запрете настройкой");
        actor.session = (await actor.client.bookings.changeOrder(actor.session, { timePeriod: target })).session;
        console.log("администратор: перенос при запрете настройкой — OK");
        continue;
      }
      assert.equal(await rescheduleAllowed(actor), false, `${actor.name}: перенос запрещён настройкой`);
      await expectRefusal(
        actor.client.bookings.changeOrder(actor.session, { timePeriod: target }),
        TorrowSdkErrorCategory.InvalidState,
        BookingWizardErrorReason.RescheduleNotAllowed,
        `${actor.name}: перенос при запрете настройкой`,
      );
    }

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    // Очистка всех сущностей, созданных сценарием: заказы, ресурсы и услуга.
    await deleteDemoService(owner, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("bookings reschedule-via-wizard — FAILED");
  console.error(error);
  process.exit(1);
});
