/**
 * Временная заметка: editReminders — добавить два напоминания → изменить одно по rid → удалить одно → clearReminders.
 * Каждая правка — одно чтение и максимум одна запись всего списка; версии нет, побеждает последняя запись.
 */
import { strict as assert } from "node:assert";
import { NoteType, PersonalReminders, type NoteItemForCreateOrUpdate } from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const draft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK reminders edit (temp)",
  data: "<p>Temporary reminders edit example.</p>",
};
const morning = PersonalReminders.create({ date: new Date("2030-04-01T07:00:00.000Z"), name: "SDK morning" });
const evening = PersonalReminders.create({ date: new Date("2030-04-01T17:00:00.000Z"), name: "SDK evening" });

async function main(): Promise<void> {
  // Сессия и профиль — единственный внешний контекст; заметку сценарий создаёт сам.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/notes-reminders-edit" });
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
    const readNames = async (id: string) =>
      ((await client.notes.get(id)).personalInfo?.personalReminders ?? []).map((reminder) => reminder.name);

    // 1. Добавить два напоминания: список у новой заметки пуст.
    const added = await client.notes.editReminders(noteId, (reminders) => {
      reminders.add(morning).add(evening);
    });
    assert.equal(added.changed, true);
    assert.deepEqual(await readNames(noteId), ["SDK morning", "SDK evening"]);
    console.log("editReminders add: два напоминания — OK");

    // 2. Изменить одно по rid: остальные поля и rid сохраняются.
    await client.notes.editReminders(noteId, (reminders) => {
      reminders.update(evening.rid!, { name: "SDK evening (moved)", date: new Date("2030-04-01T18:00:00.000Z") });
    });
    assert.deepEqual(await readNames(noteId), ["SDK morning", "SDK evening (moved)"]);
    console.log("editReminders update: одно напоминание изменено — OK");

    // 3. Без изменений — без записи.
    const unchanged = await client.notes.editReminders(noteId, () => undefined);
    assert.equal(unchanged.changed, false);

    // 4. Удалить одно по rid.
    await client.notes.editReminders(noteId, (reminders) => {
      reminders.remove(morning.rid!);
    });
    assert.deepEqual(await readNames(noteId), ["SDK evening (moved)"]);
    console.log("editReminders remove: одно напоминание удалено — OK");

    // 5. Очистить весь список.
    await client.notes.clearReminders(noteId);
    assert.deepEqual(await readNames(noteId), []);
    console.log("clearReminders: список пуст — OK");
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
