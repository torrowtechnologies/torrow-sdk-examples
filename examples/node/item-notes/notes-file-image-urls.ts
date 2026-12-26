/**
 * Html-заметка с картинкой: `client.notes.prepareAndUploadFiles` → `create` с `image` и `files` → read/download →
 * `update` с новой картинкой первой во вложениях (`Bot-yellow.jpg`), как в приложении Torrow
 * (`NoteItemService.updateItem` + `prepareForUpdateItemOnServer`: upload, затем `updateNote` с телом).
 * Аватар `image` — отдельная копия первой картинки вложений, её загружает `prepareAndUploadFiles`.
 *
 * OpenAPI: `GET .../image/puturl`, `GET .../file/puturl`, `GET .../image/info`, `GET .../file/info`,
 * `POST /notes`, `PUT /notes/{torrowId}`.
 * В create/update в `image`/`files` — только `{ id }`.
 * Скачивание: `url` из `NoteItem`, если не протух; иначе `storage.getImageInfo` / `storage.getFileInfo`.
 * Если байты загружает клиент (MCP-агент), см. `notes-file-upload-urls.ts` (`prepareFileUploadUrls`).
 * Клиент: `TokenSession + FileTokenStorage` (см. `examples/node/_shared/README.md`).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { NoteType, type FileInfo, type NoteItem, type NoteItemForCreateOrUpdate } from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { assertBytesEqual, downloadBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const CREATE_IMAGE_NAME = "Bot.jpg";
const UPDATE_IMAGE_NAME = "Bot-yellow.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";

/** Вычисление условия, нужно ли запрашивать FileInfo из сервера */
function needToGetFileInfo(fileInfo: FileInfo | null | undefined): boolean {
  return !fileInfo?.url || !fileInfo.urlExpiration || fileInfo.urlExpiration <= new Date();
}

/** Поиск FileInfo в NoteItem по fileId */
function findFileInfoInNote(note: NoteItem, fileId: string): FileInfo | undefined {
  return note.files?.find((f) => f.id === fileId);
}

// Данные для создания заметки
const createdNote: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  data: "<p>Заметка с вложением.</p>",
  name: "SDK note with Bot.jpg",
};

// Поля, меняемые при update (как partial в NoteItemBusinessService.internalUpdate)
const updatedNoteFields = {
  name: "SDK note with Bot-yellow (updated)",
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
    userAgent: "torrow-sdk-example/notes-file-image-urls",
  });

  const createImageBytes = await readSharedAssetBytes(CREATE_IMAGE_NAME);
  const updateImageBytes = await readSharedAssetBytes(UPDATE_IMAGE_NAME);

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Id заметки — до create: файлы загружаются в puturl именно этой заметки.
  const noteId = client.notes.generateId(profileId);

  // 1–2. prepareAndUploadFiles загружает Bot.jpg во вложения (file/puturl) и отдельную копию в image (image/puturl).
  const createMedia = await client.notes.prepareAndUploadFiles(noteId, {
    body: createImageBytes,
    fileName: CREATE_IMAGE_NAME,
    contentType: IMAGE_CONTENT_TYPE,
  });
  const createFileId = createMedia.files[0]?.id;
  if (!createFileId || !createMedia.image) {
    throw new Error("prepareAndUploadFiles(create): ожидаем одно вложение и копию аватара");
  }
  console.log("prepareAndUploadFiles(create):", JSON.stringify(createMedia));

  // 3. Создать заметку с картинкой в image и files (в теле — только id файлов).
  const createdNoteWithFiles: NoteItemForCreateOrUpdate = {
    ...createdNote,
    id: noteId,
    ...createMedia,
  };
  const created = await client.notes.create(createdNoteWithFiles, { profileId });
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // 4. Прочитать заметку.
  const read: NoteItem = await client.notes.get(noteId);
  console.log("get:", JSON.stringify(summarizeExampleResult(read)));

  // 5. Сверка отправленного тела с get.
  assertExampleDraftSubtreeMatchesRead(createdNoteWithFiles, read, { context: "notes-file-image/create-vs-read" });

  // 6. Скачать: URL из NoteItem, если не протух; иначе image/info и file/info.
  const imageInfo: FileInfo | null = needToGetFileInfo(read.image)
    ? await client.notes.storage.getImageInfo(noteId)
    : read.image!;
  const imageDownloadUrl = imageInfo?.url;
  if (!imageDownloadUrl) {
    throw new Error("storage.getImageInfo: нет url для скачивания");
  }
  const imageDownloaded = await downloadBytes(imageDownloadUrl);
  console.log(
    `image download: ${imageDownloaded.length} B from ${needToGetFileInfo(read.image) ? "storage.getImageInfo" : "NoteItem.image"}`,
  );

  const createFileFromNote = findFileInfoInNote(read, createFileId);

  // Для демонстрации запроса FileInfo из сервера, если URL протух
  const fileInfo: FileInfo | null = needToGetFileInfo(createFileFromNote)
    ? await client.notes.storage.getFileInfo(noteId, createFileId)
    : createFileFromNote!;

  // После успешной привязки отсутствие файла — отказ проверки upload-сценария.
  if (fileInfo === null) {
    throw new Error("Только что прикреплённое вложение отсутствует в полной заметке.");
  }
  const fileDownloadUrl = fileInfo.url;
  if (!fileDownloadUrl) {
    throw new Error("storage.getFileInfo: нет url для скачивания");
  }
  const fileDownloaded = await downloadBytes(fileDownloadUrl);
  console.log(
    `file download: ${fileDownloaded.length} B from ${needToGetFileInfo(createFileFromNote) ? "storage.getFileInfo" : "NoteItem.files"}`,
  );

  // 7. Сравнить байты после create.
  assertBytesEqual(createImageBytes, imageDownloaded, "notes-file-image/create-image-upload-vs-download");
  assertBytesEqual(createImageBytes, fileDownloaded, "notes-file-image/create-file-upload-vs-download");
  console.log("after create: image and file bytes — OK");

  // 8. Update: Bot-yellow.jpg первой во вложениях → prepareAndUploadFiles загружает её в files и новую копию в image;
  // прежний Bot.jpg остаётся вложением. Затем PUT заметки с files/image в теле.
  const updateMedia = await client.notes.prepareAndUploadFiles(
    noteId,
    [{ body: updateImageBytes, fileName: UPDATE_IMAGE_NAME, contentType: IMAGE_CONTENT_TYPE }, ...(read.files ?? [])],
    { current: read },
  );
  const updateFileId = updateMedia.files[0]?.id;
  if (!updateFileId || !updateMedia.image) {
    throw new Error("prepareAndUploadFiles(update): ожидаем новое вложение первым и новую копию аватара");
  }
  console.log("prepareAndUploadFiles(update):", JSON.stringify(updateMedia));

  const noteToUpdate: NoteItemForCreateOrUpdate = {
    ...read,
    ...updatedNoteFields,
    files: updateMedia.files,
    image: updateMedia.image,
  };
  const updated = await client.notes.update(noteToUpdate, {
    versionToCheck: read.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log("update:", JSON.stringify(summarizeExampleResult(updated)));

  // 9. Прочитать заметку после update.
  const readAfterUpdate: NoteItem = await client.notes.get(noteId);
  console.log("get (after update):", JSON.stringify(summarizeExampleResult(readAfterUpdate)));

  // 10. Сверка полей update с get.
  assertExampleDraftSubtreeMatchesRead(updatedNoteFields, readAfterUpdate, {
    context: "notes-file-image/update-vs-read",
  });

  // 11. Скачать image и оба file после update (снова: NoteItem, если URL ещё жив).
  const updateImageFromNote = readAfterUpdate.image;
  const imageInfoAfterUpdate: FileInfo | null = needToGetFileInfo(updateImageFromNote)
    ? await client.notes.storage.getImageInfo(noteId)
    : updateImageFromNote!;
  if (!imageInfoAfterUpdate?.url) {
    throw new Error("storage.getImageInfo after update: нет url");
  }
  const imageAfterUpdate = await downloadBytes(imageInfoAfterUpdate?.url);
  console.log(
    `image download after update: ${imageAfterUpdate.length} B from ${needToGetFileInfo(updateImageFromNote) ? "storage.getImageInfo" : "NoteItem.image"}`,
  );

  const newFileFromNote = findFileInfoInNote(readAfterUpdate, updateFileId);
  const newFileInfo: FileInfo | null = needToGetFileInfo(newFileFromNote)
    ? await client.notes.storage.getFileInfo(noteId, updateFileId)
    : newFileFromNote!;
  if (!newFileInfo?.url) {
    throw new Error("storage.getFileInfo (new file): нет url");
  }
  const newFileDownloaded = await downloadBytes(newFileInfo.url);
  console.log(
    `new file download: ${newFileDownloaded.length} B from ${needToGetFileInfo(newFileFromNote) ? "storage.getFileInfo" : "NoteItem.files"}`,
  );

  const oldFileFromNote = findFileInfoInNote(readAfterUpdate, createFileId);
  const oldFileInfo: FileInfo | null = needToGetFileInfo(oldFileFromNote)
    ? await client.notes.storage.getFileInfo(noteId, createFileId)
    : oldFileFromNote!;
  if (!oldFileInfo?.url) {
    throw new Error("storage.getFileInfo (original file): нет url");
  }
  const oldFileAfterUpdate = await downloadBytes(oldFileInfo.url);
  console.log(
    `original file download after update: ${oldFileAfterUpdate.length} B from ${needToGetFileInfo(oldFileFromNote) ? "storage.getFileInfo" : "NoteItem.files"}`,
  );

  // 12. Сравнить байты после update.
  assertBytesEqual(updateImageBytes, imageAfterUpdate, "notes-file-image/update-image-upload-vs-download");
  assertBytesEqual(updateImageBytes, newFileDownloaded, "notes-file-image/update-new-file-upload-vs-download");
  assertBytesEqual(createImageBytes, oldFileAfterUpdate, "notes-file-image/update-original-file-unchanged");
  console.log("after update: new image, new file, original file — OK");

  // 13. Удаление заметки
  const deletedCount = await client.notes.delete(noteId, {
    versionToCheck: readAfterUpdate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log(`delete: removed ${deletedCount} item(s)`);
  console.log("notes-file-image: create → read → download → update (file + image) → read → download → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
