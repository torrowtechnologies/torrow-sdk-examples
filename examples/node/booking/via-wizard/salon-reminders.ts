/**
 * Салон через booking wizard: клиент записывается с напоминанием «за 30 минут» → перенос changeOrder → reminderRestore.
 * Новое время — свободный слот listSlots по сессии с заказом; после — проверка напоминания и cleanup.
 * Сервер сохраняет напоминание клиенту записи, поэтому клиент — профиль текущего пользователя (без него SDK отказывает
 * `ConsumerNotCurrentUser`): записывается второй пользователь, а не владелец салона — администратор услуги записывает
 * клиента без своего профиля. Без `reminders` мастер напоминаний не создаёт.
 * Без второго пользователя (`TORROW_PEER_*`, examples/README.md) сценарий пропускается.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/salon-reminders.ts
 */
import { strict as assert } from "node:assert";
import { DeliveryChannel, PersonalReminders, PublicityType, SideStepState } from "@torrow/sdk-client";
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { salonBookingPlan, salonSpec } from "../../_shared/demo-service-specs/salon.js";
import { advanceViaWizardToCreate, DemoBookingCaller, pickLaterRescheduleSlot } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession, openPeerExampleAuthSession } from "../../_shared/session-otp-chain.js";

const MINUTE_MS = 60 * 1000;
/** За сколько минут до начала записи напомнить. */
const REMIND_BEFORE_MINUTES = 30;

async function main(): Promise<void> {
  // Владелец создаёт собственный салон: сценарий не зависит от чужих услуг. Записывается второй пользователь.
  const { client: owner } = await openExampleAuthSession({
    userAgent: "torrow-sdk-ts/examples/salon-reminders-wizard",
  });
  const client = (await openPeerExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/salon-reminders-peer" }))
    ?.client;
  if (!client) {
    console.log("bookings salon-reminders-via-wizard: нет второго пользователя (TORROW_PEER_*) — пропущено");

    return;
  }
  const created = await createDemoService(owner, salonSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Клиент видит салон и его ресурсы.
    await owner.services.updatePublicity(created.serviceId, PublicityType.PublicAvailable);
    for (const resource of created.resources.values()) {
      await owner.resources.updatePublicity(resource.item.id!, PublicityType.PublicAvailable);
    }

    // Мастер до ReadyToCreate: ресурс и время выбраны, заказа ещё нет.
    const { session } = await advanceViaWizardToCreate(client, created, salonBookingPlan, {
      caller: DemoBookingCaller.User,
    });
    const slot = session.selection.timePeriod;
    if (!slot) {
      throw new Error("ReadyToCreate без выбранного времени");
    }

    // «За N минут до начала» клиент считает от выбранного слота; фабрика ставит rid и канал Push.
    const reminder = PersonalReminders.create({
      date: new Date(slot.from.getTime() - REMIND_BEFORE_MINUTES * MINUTE_MS),
      name: "SDK salon visit",
    });

    // Напоминание уходит вместе с заказом (checkInProperties[0].reminders) — отдельной записи не нужно.
    const { session: afterCreate } = await client.bookings.create(session, { reminders: [reminder] });
    const caseId = afterCreate.caseId;
    if (!caseId) {
      throw new Error("bookings.create не вернул caseId");
    }
    caseIds.push(caseId);

    // Отдельное чтение события: напоминание сохранено у записавшегося пользователя.
    const saved = (await client.cases.get(caseId)).personalInfo?.personalReminders ?? [];
    assert.equal(saved.length, 1, "одно напоминание сохранено");
    assert.equal(saved[0]?.rid, reminder.rid, "rid фабрики сохранён");
    assert.equal(saved[0]?.date?.toISOString(), reminder.date?.toISOString(), "момент напоминания сохранён");
    assert.equal(
      saved[0]?.notificationWay?.deliveryWayList?.[0]?.deliveryChannel,
      DeliveryChannel.Push,
      "канал по умолчанию — Push",
    );
    console.log(`bookings.create: напоминание за ${REMIND_BEFORE_MINUTES} минут сохранено — OK`);

    // Перенос на следующий свободный слот (мастер проверяет слоты до записи, время берётся из listSlots). Сервер
    // удаляет напоминание раньше старого начала; changeOrder сам возвращает его, сдвинутым на ту же
    // разницу, и сообщает исход шага. Сбой шага (Failed) перенос не отменяет.
    const shifted = await pickLaterRescheduleSlot(client, afterCreate);
    const moved = await client.bookings.changeOrder(afterCreate, { timePeriod: shifted });
    assert.equal(moved.reminderRestore.state, SideStepState.Applied, "напоминание восстановлено после переноса");
    const restored = (await client.cases.get(caseId)).personalInfo?.personalReminders ?? [];
    assert.equal(restored.length, 1, "напоминание не потеряно");
    assert.equal(
      restored[0]?.date?.toISOString(),
      new Date(shifted.from.getTime() - REMIND_BEFORE_MINUTES * MINUTE_MS).toISOString(),
      "напоминание сдвинуто вместе с записью",
    );
    console.log(`bookings.changeOrder: reminderRestore=${moved.reminderRestore.state} — OK`);
    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    // Очистка всех сущностей, созданных сценарием: событие записи, ресурсы и услуга.
    await deleteDemoService(owner, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("bookings salon-reminders-via-wizard — FAILED");
  console.error(error);
  process.exit(1);
});
