/**
 * Временная заметка: повтор в обе стороны с timeZone → два повторяющихся напоминания → read → describe → create → повторная запись → cleanup.
 * Повтор — общая модель Recurrence; сервер хранит cron в UTC, часовой пояс знает только вызывающий.
 */
import { strict as assert } from "node:assert";
import {
  DeliveryChannel,
  NoteType,
  PersonalReminders,
  RecurrenceFrequency,
  RecurrenceWeekday,
  type NoteItemForCreateOrUpdate,
  type PersonalReminder,
} from "@torrow/sdk-client";
import {
  recurrenceFromRecurringConditions,
  recurrenceToRecurringConditions,
  type RecurrenceWeekly,
} from "@torrow/sdk-client/builders";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const draft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK recurring reminder (temp)",
  data: "<p>Temporary recurring reminder example.</p>",
};

// Ежедневное напоминание: первое срабатывание — 09:30 UTC, дальше каждый день до 3 марта включительно.
// Окончание задаётся датой: число срабатываний сервер меняет сам при каждой записи списка.
const dailyAt = new Date("2030-03-01T09:30:00.000Z");
const dailyEnd = new Date("2030-03-03T09:30:00.000Z");
const daily = PersonalReminders.create({
  date: dailyAt,
  name: "SDK daily reminder",
  repeat: { frequency: RecurrenceFrequency.Daily, endDate: dailyEnd },
  channels: [DeliveryChannel.Push],
});

// Еженедельное напоминание по понедельникам и четвергам в 08:30 по Токио. Опорный момент — понедельник
// 2030-03-04 08:30 JST, это воскресенье 23:30 UTC: дни недели в UTC-cron сдвигаются на день назад.
const TOKYO = "Asia/Tokyo";
const weeklyAt = new Date("2030-03-03T23:30:00.000Z");
const weeklyRepeat: RecurrenceWeekly = {
  frequency: RecurrenceFrequency.Weekly,
  weekdays: [RecurrenceWeekday.Monday, RecurrenceWeekday.Thursday],
  timeZone: TOKYO,
};
const weekly = PersonalReminders.create({ date: weeklyAt, name: "SDK weekly Tokyo reminder", repeat: weeklyRepeat });

/** Ожидаемый UTC-cron: понедельник и четверг по Токио — воскресенье (0) и среда (3) по UTC. */
const WEEKLY_UTC_CRON = "30 23 * * 0,3";

/** Смысловые поля напоминания, которые круговая поездка должна сохранить. */
function meaning(reminder: PersonalReminder | undefined): string {
  return JSON.stringify({
    rid: reminder?.rid,
    name: reminder?.name,
    date: reminder?.date?.toISOString(),
    cron: reminder?.recurringConditions?.cron,
    endDate: reminder?.recurringConditions?.endDate?.toISOString(),
    channels: reminder?.notificationWay?.deliveryWayList?.map((way) => way.deliveryChannel),
  });
}

async function main(): Promise<void> {
  // Преобразования повтора без HTTP: те же функции использует фабрика и разбор напоминания.
  const conditions = recurrenceToRecurringConditions(weeklyRepeat, weeklyAt);
  assert.equal(conditions.cron, WEEKLY_UTC_CRON, "дни недели переведены из Токио в UTC");

  // Обратный разбор с тем же timeZone возвращает исходный повтор; без него дни читаются по UTC.
  const inTokyo = recurrenceFromRecurringConditions(conditions, { anchor: weeklyAt, timeZone: TOKYO });
  assert.deepEqual(inTokyo?.recurrence, weeklyRepeat, "круговая поездка повтора в Токио");
  const inUtc = recurrenceFromRecurringConditions(conditions, { anchor: weeklyAt });
  assert.ok(inUtc?.recurrence.frequency === RecurrenceFrequency.Weekly, "без timeZone правило то же");
  assert.deepEqual(
    inUtc.recurrence.weekdays,
    [RecurrenceWeekday.Sunday, RecurrenceWeekday.Wednesday],
    "без timeZone дни недели — по UTC",
  );
  console.log(`recurrence: ${conditions.cron} ⇄ Monday, Thursday (${TOKYO}) — OK`);

  // Сессия и профиль — единственный внешний контекст; заметку сценарий создаёт сам.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/notes-reminders-recurring" });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временной заметки");
  }
  let noteId: string | undefined;
  let primaryError: unknown;

  try {
    const created = await client.notes.create(draft, { profileId });
    noteId = created.id ?? undefined;
    if (!noteId) {
      throw new Error("create не вернул id заметки");
    }

    // Запись списка из двух повторяющихся напоминаний (полная замена списка).
    await client.notes.updateReminders(noteId, [daily, weekly]);

    // Чтение: cron сохранён как построен фабрикой; date — ближайшее срабатывание по расчёту сервера, здесь первое.
    const saved = (await client.notes.get(noteId)).personalInfo?.personalReminders ?? [];
    const savedDaily = saved.find((reminder) => reminder.rid === daily.rid);
    const savedWeekly = saved.find((reminder) => reminder.rid === weekly.rid);
    assert.ok(savedDaily && savedWeekly, "оба напоминания прочитаны");
    assert.equal(savedDaily.recurringConditions?.cron, "30 9 * * *", "ежедневно в 09:30 UTC");
    assert.equal(savedDaily.date?.toISOString(), dailyAt.toISOString(), "ближайшее срабатывание — первое");
    assert.equal(savedWeekly.recurringConditions?.cron, WEEKLY_UTC_CRON, "cron еженедельного в UTC");

    // Разбор прочитанных напоминаний в понятия SDK. Часовой пояс сервер не хранит: его передаёт вызывающий,
    // тот же, что при сборке, — иначе дни недели прочитаются по UTC.
    const dailyDescription = PersonalReminders.describe(savedDaily);
    assert.equal(dailyDescription.repeat?.frequency, RecurrenceFrequency.Daily, "правило распознано как Daily");
    assert.equal(dailyDescription.repeat?.endDate?.toISOString(), dailyEnd.toISOString(), "окончание сохранено");
    assert.deepEqual(dailyDescription.channels, [DeliveryChannel.Push], "канал доставки — Push");
    const weeklyDescription = PersonalReminders.describe(savedWeekly, { timeZone: TOKYO });
    assert.deepEqual(weeklyDescription.repeat, weeklyRepeat, "еженедельный повтор распознан в Токио");
    console.log(`describe: ${dailyDescription.repeat?.frequency}, ${weeklyDescription.repeat?.frequency} — OK`);

    // Сборка обратно из описаний и повторная запись: смысл напоминаний не меняется. Единственное известное
    // изменение круговой поездки — сервер уменьшает remainingCount; здесь он не задан (без ограничения).
    const rebuilt = [dailyDescription, weeklyDescription].map((description) => PersonalReminders.create(description));
    assert.equal(meaning(rebuilt[0]), meaning(savedDaily), "ежедневное собрано без изменения смысла");
    assert.equal(meaning(rebuilt[1]), meaning(savedWeekly), "еженедельное собрано без изменения смысла");
    await client.notes.updateReminders(noteId, rebuilt);

    // Повторное чтение подтверждает, что запись собранного списка ничего не изменила.
    const reread = (await client.notes.get(noteId)).personalInfo?.personalReminders ?? [];
    assert.equal(meaning(reread.find((r) => r.rid === daily.rid)), meaning(savedDaily), "ежедневное не изменилось");
    assert.equal(meaning(reread.find((r) => r.rid === weekly.rid)), meaning(savedWeekly), "еженедельное не изменилось");
    console.log("describe → create → updateReminders: смысл напоминаний сохранён — OK");
  } catch (error: unknown) {
    primaryError = error;
  }

  if (primaryError !== undefined) {
    // После неизвестного исхода записи ничего не повторяем и не удаляем вслепую: id остаётся для ручной проверки.
    if (noteId) {
      console.error(`Сценарий остановлен; проверьте состояние noteId=${noteId}. Автоматического cleanup нет.`);
    }
    throw primaryError;
  }

  // Очистка — только созданной этим сценарием заметки и только после успешной проверки.
  if (!noteId) {
    throw new Error("Внутренняя ошибка сценария: после успешной проверки отсутствует noteId");
  }
  const deleted = await client.notes.delete(noteId, {
    isNeedAnnouncement: false,
  });
  assert.equal(deleted, 1, "delete: ожидается удаление одной заметки");
  console.log("cleanup: временная заметка удалена — OK");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
