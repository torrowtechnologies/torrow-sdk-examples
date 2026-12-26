/**
 * Временное событие: напоминание «за 15 минут» → перенос на час `cases.patch` → смена имени → read → cleanup.
 * Сервер при любой записи события удаляет у участника напоминания раньше старого начала; `cases.patch` сам возвращает
 * их, сдвинутыми на разницу начал, и сообщает исход шага в `reminderRestore`.
 */
import { strict as assert } from "node:assert";
import { PersonalReminders, SideStepState } from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const HOUR_MS = 60 * 60 * 1000;

async function main(): Promise<void> {
  // Сессия и профиль — единственный внешний контекст; событие сценарий создаёт сам.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/cases-reminder-reschedule" });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временного события");
  }

  // Событие через 6 часов, создатель — участник: только тогда сервер сохраняет reminders при создании.
  const beginDate = new Date(Date.now() + 6 * HOUR_MS);
  const caseItem = {
    name: "SDK reminder reschedule (temp)",
    beginDate,
    endDate: new Date(beginDate.getTime() + HOUR_MS),
  };

  // «За 15 минут до начала»: момент до начала, а если он уже прошёл — само начало, как в приложении.
  const remindAt = beginDate.getTime() - 15 * 60 * 1000;
  const reminders = [
    PersonalReminders.create({
      date: new Date(remindAt < Date.now() ? beginDate.getTime() : remindAt),
      name: "SDK 15 min before",
    }),
  ];
  let caseId: string | undefined;
  let primaryError: unknown;

  try {
    caseId = (await client.cases.create(caseItem, { profileId, checkIn: { reminders } })).id ?? undefined;
    if (!caseId) {
      throw new Error("cases.create не вернул id события");
    }

    // Перенос на час позже: восстановление напоминаний встроено, флаг не нужен.
    const movedBegin = new Date(beginDate.getTime() + HOUR_MS);
    const moved = await client.cases.patch(caseId, {
      beginDate: movedBegin,
      endDate: new Date(movedBegin.getTime() + HOUR_MS),
    });

    // Сбой шага не отменяет перенос: при Failed приложение может перечитать и записать список само.
    assert.equal(moved.reminderRestore.state, SideStepState.Applied, "напоминание восстановлено после переноса");
    const saved = (await client.cases.get(caseId)).personalInfo?.personalReminders ?? [];
    assert.equal(saved.length, 1, "напоминание восстановлено");
    assert.equal(
      saved[0]?.date?.toISOString(),
      new Date(movedBegin.getTime() - 15 * 60 * 1000).toISOString(),
      "напоминание за 15 минут до нового начала",
    );
    console.log("cases.patch: напоминание за 15 минут до нового начала — OK");

    // Запись без смены начала: сервер всё равно удаляет напоминание раньше начала, и SDK снова его восстанавливает.
    // NotRequired здесь значил бы, что сервер напоминание не тронул (так станет после исправления на сервере).
    const renamed = await client.cases.patch(caseId, { name: "SDK reminder reschedule (renamed, temp)" });
    assert.ok(
      renamed.reminderRestore.state === SideStepState.Applied ||
        renamed.reminderRestore.state === SideStepState.NotRequired,
      `шаг восстановления после смены имени завершён без ошибки: ${renamed.reminderRestore.state}`,
    );
    const afterRename = (await client.cases.get(caseId)).personalInfo?.personalReminders ?? [];
    assert.equal(afterRename.length, 1, "напоминание не потеряно");
    assert.equal(afterRename[0]?.date?.toISOString(), saved[0]?.date?.toISOString(), "напоминание осталось на месте");
    console.log(`cases.patch (name): reminderRestore=${renamed.reminderRestore.state}, напоминание сохранено — OK`);
  } catch (error: unknown) {
    primaryError = error;
  }

  if (primaryError !== undefined) {
    // После неизвестного исхода записи ничего не повторяем и не удаляем вслепую: id остаётся для ручной проверки.
    if (caseId) {
      console.error(`Сценарий остановлен; проверьте состояние caseId=${caseId}. Автоматического cleanup нет.`);
    }
    throw primaryError;
  }

  // Очистка — только созданного этим сценарием события и только после успешной проверки.
  if (!caseId) {
    throw new Error("Внутренняя ошибка сценария: после успешной проверки отсутствует caseId");
  }
  const deleted = await client.cases.delete(caseId);
  assert.equal(deleted, 1, "delete: ожидается удаление одного события");
  console.log("cleanup: временное событие удалено — OK");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
