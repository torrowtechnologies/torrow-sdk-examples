/**
 * Временная заметка: PersonalReminders → updateReminders → read → cleanup.
 * Фабрика задаёт rid и канал Push (без канала сервер напоминание не отправит); явный generateRid нужен,
 * когда идентичность должна пережить повторный вызов.
 */
import { strict as assert } from "node:assert";
import {
  DeliveryChannel,
  generateRid,
  NoteType,
  PersonalReminders,
  type NoteItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const draft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK reminders (temp)",
  data: "<p>Temporary reminder example.</p>",
};
const stableRid = generateRid();
const reminders = [
  PersonalReminders.create({ date: new Date("2030-01-01T10:00:00.000Z"), name: "SDK reminder" }),
  PersonalReminders.create({ date: new Date("2030-01-02T10:00:00.000Z"), name: "SDK stable rid", rid: stableRid }),
];

async function main(): Promise<void> {
  // Сессия и профиль — единственный внешний контекст; заметку сценарий создаёт сам.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/notes-update-reminders" });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временной заметки");
  }
  let noteId: string | undefined;
  let primaryError: unknown;

  try {
    // Подготовка создаёт собственную временную заметку; только подтверждённый id разрешает дальнейшие шаги.
    const created = await client.notes.create(draft, { profileId });
    noteId = created.id ?? undefined;
    if (!noteId) {
      throw new Error("create не вернул id заметки");
    }

    // Setter полностью заменяет список; rid обоих напоминаний задан фабрикой, второй заранее стабилен для повтора.
    await client.notes.updateReminders(noteId, reminders);

    // Отдельное чтение подтверждает серверное состояние; ответ setter содержит только метаданные.
    const read = await client.notes.get(noteId);
    const saved = read.personalInfo?.personalReminders;
    assert.equal(saved?.length, 2, "ожидаются два сохранённых напоминания");
    assert.equal(saved?.[0]?.rid, reminders[0]?.rid, "rid фабрики должен сохраниться");
    assert.equal(saved?.[1]?.rid, stableRid, "явный rid должен сохраниться");
    assert.equal(
      saved?.[0]?.notificationWay?.deliveryWayList?.[0]?.deliveryChannel,
      DeliveryChannel.Push,
      "фабрика задаёт канал Push",
    );
    console.log("updateReminders: PersonalReminders.create + explicit rid — OK");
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

  // Очистка допустима только после подтверждённой read-проверки и затрагивает лишь созданную этим сценарием заметку.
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
