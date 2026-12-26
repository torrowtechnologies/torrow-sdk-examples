/**
 * Html-заметка с текстовым файлом — как в приложении Torrow:
 * клиентский `noteId` → `client.notes.prepareAndUploadFiles` (загрузка в `file/puturl`) → `create` с `files: [{ id }]` →
 * read → download. В наборе нет картинок, поэтому `prepareAndUploadFiles` не возвращает `image`.
 *
 * OpenAPI: `GET .../file/puturl`, `GET .../file/info`, `POST /notes`.
 * Клиент: `TokenSession + FileTokenStorage` (см. `examples/node/_shared/README.md`).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { NoteType, type NoteItemForCreateOrUpdate } from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { assertBytesEqual, downloadBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const FILE_NAME = "sdk-notes-file-example.txt";
const FILE_TEXT = "Hello from torrow-sdk-ts notes-file example.\nTimestamp: 2026-05-16.";
const FILE_BYTES = new TextEncoder().encode(FILE_TEXT);
const FILE_CONTENT_TYPE = "text/plain; charset=utf-8";

// Данные для создания заметки
const createdNote: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  data: "<p>Заметка с вложением.</p>",
  name: "SDK note with text file",
};

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/notes-file-text-urls",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Id заметки — до create: файл загружается в puturl именно этой заметки.
  const noteId = client.notes.generateId(profileId);

  // 1. prepareAndUploadFiles загружает файл во вложения; картинок нет → ключа image в результате нет.
  const media = await client.notes.prepareAndUploadFiles(noteId, {
    body: FILE_BYTES,
    fileName: FILE_NAME,
    contentType: FILE_CONTENT_TYPE,
  });
  const fileId = media.files[0]?.id;
  if (!fileId || "image" in media) {
    throw new Error("prepareAndUploadFiles: ожидаем одно вложение и без image");
  }
  console.log("prepareAndUploadFiles:", JSON.stringify(media));

  // 2. Создать заметку с файлом (тело с заранее выданными id).
  const createdNoteWithFiles: NoteItemForCreateOrUpdate = {
    ...createdNote,
    id: noteId,
    ...media,
  };
  const created = await client.notes.create(createdNoteWithFiles, { profileId });
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // 3. Прочитать заметку с файлом.
  const read = await client.notes.get(noteId);
  console.log("get:", JSON.stringify(summarizeExampleResult(read)));

  // 4. Сверка отправленного тела с get (как в notes-crud).
  assertExampleDraftSubtreeMatchesRead(createdNoteWithFiles, read, { context: "notes-file/create-vs-read" });

  // 5. Скачать файл.
  const downloadInfo = await client.notes.storage.getFileInfo(noteId, fileId);

  // В этом upload-сценарии связь только что создана; её отсутствие нарушает ожидаемый результат.
  if (downloadInfo === null) {
    throw new Error("Только что прикреплённое вложение отсутствует в полной заметке.");
  }
  const downloadUrl = downloadInfo.url;
  if (!downloadUrl) {
    throw new Error("storage.getFileInfo: нет url для скачивания");
  }
  const downloaded = await downloadBytes(downloadUrl);
  console.log(`download: ${downloaded.length} B from file/info.url`);

  // 6. Сравнить файлы.
  assertBytesEqual(FILE_BYTES, downloaded, "notes-file/upload-vs-download");
  console.log("file bytes: upload vs download — OK");

  // 7. Удаление заметки
  const deletedCount = await client.notes.delete(noteId);
  console.log(`delete: removed ${deletedCount} item(s)`);
  console.log("notes-file: prepareAndUploadFiles → create → read → compare → download → compare — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
