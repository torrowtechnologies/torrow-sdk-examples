/**
 * Создание заметки со всеми полями **`NoteItemForCreateOrUpdate`**
 * (без исключённых `TorrowItemKeysExcludedFromItemWriteBody`: `meta`, `personalInfo`, `groupInfo`,
 * `publicityType`, `searchMode`, `anyoneAccess`, `tags`, `solutionData`, …).
 * С **`Bot.jpg`** во вложениях через **`client.notes.prepareAndUploadFiles`**: файл уходит в **`files`**, а аватар **`image`** —
 * отдельная копия первой картинки. Затем `get` + сверка и проверка байтов image и вложения.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**). **`profileId`** — query к `create` из `profiles.list`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { ImagePreviewSize, type NoteItemForCreateOrUpdate, NoteType } from "@torrow/sdk-client";
import {
  assertExampleSavedMatchesServer,
  exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid,
} from "../_shared/assert-example-data.js";
import { assertFileInfoBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const IMAGE_NAME = "Bot.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";

/** Writable-поля NoteItem (без id/image/files — добавляются из prepareAndUploadFiles). */
function buildNoteExtended(): NoteItemForCreateOrUpdate {
  return {
    noteType: NoteType.Html,
    name: "SDK notes-create-extended",
    data: "<p>Полное тело NoteItemForCreateOrUpdate (SDK example).</p>",
    imagePreviewSize: ImagePreviewSize.Small,
  };
}

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/notes-create-extended",
  });

  // 1. Локальный файл.
  const imageBytes = await readSharedAssetBytes(IMAGE_NAME);

  // 2. Профиль — query `profileId` у create.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // 3. Id заметки — до create: файлы загружаются в puturl именно этой заметки.
  const noteId = client.notes.generateId(profileId);

  // 4. prepareAndUploadFiles загружает Bot.jpg во вложения и отдельную копию в image; заметку он не сохраняет.
  // Если create ниже не удастся, загруженные файлы останутся непривязанными (SDK их не удаляет).
  const media = await client.notes.prepareAndUploadFiles(noteId, {
    body: imageBytes,
    fileName: IMAGE_NAME,
    contentType: IMAGE_CONTENT_TYPE,
  });
  const fileId = media.files[0]?.id;
  if (!fileId || !media.image) {
    throw new Error("prepareAndUploadFiles: ожидаем одно вложение и копию аватара");
  }
  console.log("prepareAndUploadFiles:", JSON.stringify(media));

  // 5. Create: все writable-поля + id + фрагмент { files, image }.
  const draft: NoteItemForCreateOrUpdate = {
    ...buildNoteExtended(),
    id: noteId,
    ...media,
  };
  const created = await client.notes.create(draft, { profileId });
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // 6. Прочитать и сверить отправленное тело с get.
  const read = await client.notes.get(noteId);
  console.log("get:", JSON.stringify(summarizeExampleResult(read)));
  assertExampleSavedMatchesServer(
    draft,
    read,
    [exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid({ subtreeContext: "notes-create-extended" })],
    "notes-create-extended",
  );

  // 7. Скачать image и вложение и сравнить байты с Bot.jpg.
  await assertFileInfoBytes(
    await client.notes.storage.getImageInfo(noteId),
    imageBytes,
    "notes-create-extended/image-upload-vs-download",
  );
  await assertFileInfoBytes(
    await client.notes.storage.getFileInfo(noteId, fileId),
    imageBytes,
    "notes-create-extended/file-upload-vs-download",
  );
  console.log("Поля после create совпадают с ответом get (рекурсивно по поддереву draft).");

  // 8. Удаление созданной заметки (без рекурсии и без прикреплённых вложенных элементов).
  const deletedCount = await client.notes.delete(noteId);
  console.log(`cleanup delete: removed ${deletedCount} item(s)`);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
