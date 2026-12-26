/**
 * Аватар заметки через `client.notes.prepareAndUploadFiles` — текст + картинка → картинка в конец → перестановка → только текст.
 *
 * Вложения `files` — весь список в нужном порядке, аватар `image` — отдельная копия первой картинки списка
 * (как в приложении Torrow). Последний шаг — пустой список.
 *
 * После каждого шага пример сверяет порядок `files` и байты `image` через `storage.getImageInfo`, в конце
 * удаляет заметку. Последний шаг отвечает на вопрос, очищает ли `patch` с `files: []` список вложений.
 *
 * Сессия: `openExampleAuthSession` (`TorrowAuth.connect` / OTP) (см. `examples/node/_shared/README.md`).
 * @exampleMutates true
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  isImageFileName,
  NoteType,
  type FileInfo,
  type FileUploadSource,
  type NoteItem,
  type NoteItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { assertFileInfoBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const TEXT_NAME = "readme.txt";
const BOT_NAME = "Bot.jpg";
const YELLOW_NAME = "Bot-yellow.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";

/** Текстовое вложение: не картинка, поэтому аватаром никогда не становится. */
const TEXT_FILE: FileUploadSource = {
  body: new TextEncoder().encode("Текстовое вложение заметки (SDK example)."),
  fileName: TEXT_NAME,
  contentType: "text/plain",
};

/** Литеральные поля заметки; `id`, `files` и `image` добавляются из `prepareAndUploadFiles`. */
const noteDraft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK notes-avatar",
  data: "<p>Аватар заметки — копия первой картинки вложений.</p>",
};

const jpg = (body: Uint8Array, fileName: string): FileUploadSource => ({
  body,
  fileName,
  contentType: IMAGE_CONTENT_TYPE,
});

/** Вложение текущей заметки по имени файла. */
function byName(files: readonly FileInfo[] | null | undefined, name: string): FileInfo {
  const file = files?.find((f) => f.fileName === name);
  if (!file) {
    throw new Error(`Нет вложения ${name}`);
  }

  return file;
}

/** Проверяет порядок вложений по именам файлов. */
function assertFileNames(note: NoteItem, expected: readonly string[], context: string): void {
  const actual = (note.files ?? []).map((f) => f.fileName);
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${context}: files ${JSON.stringify(actual)}, ожидалось ${JSON.stringify(expected)}`);
  }
  console.log(`${context}: files ${JSON.stringify(actual)} — OK`);
}

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/notes-avatar" });

  // Байты двух разных картинок из общих assets: по ним проверяется, копия какой картинки стала аватаром.
  const botBytes = await readSharedAssetBytes(BOT_NAME);
  const yellowBytes = await readSharedAssetBytes(YELLOW_NAME);

  // Профиль-владелец заметки: берём первый Профиль текущего пользователя, без ручных ID.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Id заметки нужен до create: файлы загружаются в puturl именно этой заметки.
  const noteId = client.notes.generateId(profileId);
  let noteCreated = false;

  try {
    // 1. Текст и картинка: аватар — копия первой картинки, то есть Bot.jpg (отдельный файл в image/puturl).
    const created = await client.notes.prepareAndUploadFiles(noteId, [TEXT_FILE, jpg(botBytes, BOT_NAME)]);
    if (created.files.length !== 2 || !created.image) {
      throw new Error("prepareAndUploadFiles(create): ожидаем два вложения и копию аватара");
    }
    if (created.files.some((file) => file.id === created.image?.id)) {
      throw new Error("prepareAndUploadFiles(create): аватар должен быть отдельным файлом");
    }
    await client.notes.create({ ...noteDraft, id: noteId, ...created }, { profileId });
    noteCreated = true;
    let current = await client.notes.get(noteId);
    console.log("create:", JSON.stringify(summarizeExampleResult(current)));
    assertFileNames(current, [TEXT_NAME, BOT_NAME], "notes-avatar/create");
    await assertFileInfoBytes(await client.notes.storage.getImageInfo(noteId), botBytes, "notes-avatar/image-create");

    // 2. Картинка в конец: первая картинка не сменилась → ключа image нет, аватар прежний.
    const imageIdBeforeAppend = current.image?.id;
    const appended = await client.notes.prepareAndUploadFiles(
      noteId,
      [...(current.files ?? []), jpg(yellowBytes, YELLOW_NAME)],
      {
        current,
      },
    );
    if ("image" in appended) {
      throw new Error("prepareAndUploadFiles(append): первая картинка та же — ключа image быть не должно");
    }
    await client.notes.patch(noteId, appended);
    current = await client.notes.get(noteId);
    assertFileNames(current, [TEXT_NAME, BOT_NAME, YELLOW_NAME], "notes-avatar/append");
    if (current.image?.id !== imageIdBeforeAppend) {
      throw new Error("notes-avatar/append: аватар не должен был смениться");
    }
    await assertFileInfoBytes(await client.notes.storage.getImageInfo(noteId), botBytes, "notes-avatar/image-append");

    // 3. Жёлтую картинку первой: прикреплённый файл скачивается и загружается новой копией в image.
    const reordered = [YELLOW_NAME, TEXT_NAME, BOT_NAME].map((name) => byName(current.files, name));
    const reorderedFiles = await client.notes.prepareAndUploadFiles(noteId, reordered, { current });
    if (!reorderedFiles.image || reorderedFiles.image.id === current.image?.id) {
      throw new Error("prepareAndUploadFiles(reorder): ожидаем новую копию аватара");
    }
    await client.notes.patch(noteId, reorderedFiles);
    current = await client.notes.get(noteId);
    assertFileNames(current, [YELLOW_NAME, TEXT_NAME, BOT_NAME], "notes-avatar/reorder");
    await assertFileInfoBytes(
      await client.notes.storage.getImageInfo(noteId),
      yellowBytes,
      "notes-avatar/image-reorder",
    );

    // 4. Только текст: картинок нет → image: null.
    const textOnly = (current.files ?? []).filter((file) => !isImageFileName(file.fileName));
    const textOnlyFiles = await client.notes.prepareAndUploadFiles(noteId, textOnly, { current });
    if (textOnlyFiles.image !== null) {
      throw new Error("prepareAndUploadFiles(text only): ожидаем image: null");
    }
    await client.notes.patch(noteId, textOnlyFiles);
    current = await client.notes.get(noteId);
    assertFileNames(current, [TEXT_NAME], "notes-avatar/text-only");
    if ((await client.notes.storage.getImageInfo(noteId)) !== null) {
      throw new Error("notes-avatar/text-only: аватар не снят");
    }
    console.log("notes-avatar/text-only: image null — OK");

    // 5. Пустой набор: аватара уже нет → { files: [] }. Проверяем, что patch с files: [] очищает список.
    const emptyFiles = await client.notes.prepareAndUploadFiles(noteId, null, { current });
    if (emptyFiles.files.length !== 0 || "image" in emptyFiles) {
      throw new Error("prepareAndUploadFiles(empty): ожидаем { files: [] }");
    }
    await client.notes.patch(noteId, emptyFiles);
    current = await client.notes.get(noteId);
    assertFileNames(current, [], "notes-avatar/empty (patch files: [] очищает список)");
    console.log(`notes-avatar/empty: get files ${current.files === undefined ? "отсутствует" : "= []"}`);
  } finally {
    if (noteCreated) {
      try {
        const deletedCount = await client.notes.delete(noteId);
        console.log(`cleanup delete: removed ${deletedCount} item(s)`);
      } catch (error) {
        console.error(`cleanup note ${noteId}:`, error);
      }
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
