/**
 * CRUD Html-заметки — `client.notes.create` → `get` → `update` → `get` → `delete`.
 *
 * Пример создаёт свой временный элемент, проверяет каждое изменение чтением и удаляет элемент в конце.
 * Из `_shared/` взята только обвязка: вход (`openExampleAuthSession`), сравнение отправленного с прочитанным
 * (`assertExampleDraftSubtreeMatchesRead`) и короткий вывод (`summarizeExampleResult`).
 * Тела create/update и `id` заметки — в коде; `id` берётся из ответа **`create`**.
 * Запуск: npx tsx --env-file=.env examples/node/item-notes/notes-crud.ts
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { NoteType, type NoteItemForCreateOrUpdate } from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Данные для создания заметки
const createdNote: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK notes-crud (create)",
  data: "<p>Hello from torrow-sdk-ts notes-crud example.</p>",
};

// Данные для обновления заметки
const updatedNote: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK notes-crud (updated)",
  data: "<p>Updated body from notes-crud example.</p>",
};

async function main(): Promise<void> {
  // Вход: вспомогательная функция примеров берёт учётную запись из .env, при первом запуске спрашивает код из письма и
  // сохраняет токены в файл, поэтому следующий запуск обходится без кода. В приложении на её месте —
  // TorrowAuth.connect и TorrowAuth.loginWithOtp (см. auth/functional/login.ts).
  // `client` готов к вызовам: access-токен SDK подставляет и обновляет сам.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/notes-crud",
  });

  // Получение серверного default или первого доступного профиля для участия в элементе
  const defaultProfile = await client.user.profiles.getDefault();
  const profileId = defaultProfile?.id;
  if (!profileId) {
    throw new Error("Нет доступного профиля пользователя или у него отсутствует id. Создай профиль в приложении.");
  }

  // Создание заметки
  const created = await client.notes.create(createdNote, { profileId });
  const noteId = created.id;
  if (!noteId) {
    throw new Error("create: в ответе нет id заметки");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // Чтение заметки после создания + сверка полей с createdNote
  const readAfterCreate = await client.notes.get(noteId);
  console.log("get (after create):", JSON.stringify(summarizeExampleResult(readAfterCreate)));

  // Проверяем, что элемент создан с выбранным доступным профилем.
  if (readAfterCreate.personalInfo?.profileId !== profileId) {
    throw new Error("create: профиль участия не совпадает с выбранным профилем");
  }
  assertExampleDraftSubtreeMatchesRead(createdNote, readAfterCreate, { context: "notes-crud/create" });

  // Обновление заметки телом updatedNote
  const noteToUpdate: NoteItemForCreateOrUpdate = {
    ...readAfterCreate,
    ...updatedNote,
  };
  const updated = await client.notes.update(noteToUpdate, {
    // versionToCheck: SDK кладёт версию прочитанной заметки в meta.version тела — сервер проверяет её при записи.
    versionToCheck: readAfterCreate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log("update:", JSON.stringify(summarizeExampleResult(updated)));

  // Чтение заметки после обновления + сверка с updatedNote
  const readAfterUpdate = await client.notes.get(noteId);
  console.log("get (after update):", JSON.stringify(summarizeExampleResult(readAfterUpdate)));
  assertExampleDraftSubtreeMatchesRead(updatedNote, readAfterUpdate, { context: "notes-crud/update" });

  // Удаление созданной заметки (без рекурсии и без прикрепленных вложенных элементов)
  const deletedCount = await client.notes.delete(noteId, {
    versionToCheck: readAfterUpdate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log(`delete: removed ${deletedCount} item(s)`);
  if (deletedCount !== 1) {
    throw new Error("delete: ожидалось удаление одного временного элемента");
  }
  console.log("notes-crud: create → read → update → read → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
