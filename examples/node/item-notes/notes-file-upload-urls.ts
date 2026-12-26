/**
 * Файлы заметки загружает клиент: `client.notes.prepareFileUploadUrls` → PUT по выданным URL → `create` / `patch`.
 *
 * Пара к `prepareAndUploadFiles` с теми же правилами набора и аватара, но SDK не получает байтов: он выдаёт presigned
 * URL и фрагмент `{ files, image? }`. Так работает, например, MCP-сервер: агент сам загружает файлы своим HTTP-клиентом,
 * а через MCP проходят только URL и id. Загрузку здесь выполняет функция `uploadByUrls` — без SDK и без токена
 * Torrow; список загрузок передаётся ей как JSON, как в ответе MCP-инструмента.
 *
 * Сценарий: текст + картинка (две загрузки списка и копия аватара) → картинка в конец (аватар не меняется) →
 * перестановка (копия уже прикреплённой картинки по ссылке на скачивание) → только текст (`image: null`, загрузок нет).
 * После каждого шага пример сверяет порядок `files` и байты `image`, в конце удаляет заметку.
 *
 * Сессия: `openExampleAuthSession` (`TorrowAuth.connect` / OTP) (см. `examples/node/_shared/README.md`).
 * @exampleMutates true
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  FileUploadUrlSourceKind,
  FileUploadUrlTarget,
  isImageFileName,
  NoteType,
  type FileInfo,
  type FileUploadUrl,
  type NoteItem,
  type NoteItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { assertFileInfoBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const TEXT_NAME = "readme.txt";
const BOT_NAME = "Bot.jpg";
const YELLOW_NAME = "Bot-yellow.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";
const TEXT_CONTENT_TYPE = "text/plain";

/** Байты текстового вложения: не картинка, поэтому аватаром никогда не становится. */
const TEXT_BYTES = new TextEncoder().encode("Текстовое вложение заметки (SDK example, upload URLs).");

/** Литеральные поля заметки; `id`, `files` и `image` добавляются из фрагмента `prepareFileUploadUrls`. */
const noteDraft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK notes-file-upload-urls",
  data: "<p>Файлы заметки загружены клиентом по presigned URL.</p>",
};

/**
 * Загрузка по выданным URL — то, что делает агент или другой клиент. Без SDK и без токена Torrow: только `fetch`,
 * presigned URL и заголовки из результата. `Authorization` не добавляется: подпись уже в URL, а второй способ
 * аутентификации хранилище отклоняет.
 * @param uploadsJson — `uploads` из `prepareFileUploadUrls`, сериализованные как в ответе MCP-инструмента.
 * @param bytesByKey — байты клиента по `clientKey` (у агента — пути к файлам на диске).
 */
async function uploadByUrls(uploadsJson: string, bytesByKey: ReadonlyMap<string, Uint8Array>): Promise<void> {
  const uploads = JSON.parse(uploadsJson) as FileUploadUrl[];
  for (const upload of uploads) {
    // Байты: свой файл по clientKey или копия уже прикреплённого файла по presigned GET URL.
    let body: Uint8Array | undefined;
    if (upload.source.kind === FileUploadUrlSourceKind.Copy) {
      const download = await fetch(upload.source.copyFrom.url);
      if (!download.ok) {
        throw new Error(`GET ${upload.fileName}: HTTP ${download.status}`);
      }
      body = new Uint8Array(await download.arrayBuffer());
    } else {
      body = bytesByKey.get(upload.source.clientKey ?? "");
    }
    if (!body) {
      throw new Error(`Нет байтов для ${upload.fileName}`);
    }

    // Тело целиком (с Content-Length), метод и Content-Type — из результата SDK.
    const response = await fetch(upload.request.url, {
      method: upload.request.method,
      headers: upload.request.headers,

      // Копия в обычном ArrayBuffer: так требует тип тела fetch (BodyInit).
      body: new Uint8Array(body),
    });
    if (!response.ok) {
      throw new Error(`PUT ${upload.fileName}: HTTP ${response.status}`);
    }
  }
}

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

/** Краткая сводка загрузок для лога: без URL, потому что presigned URL — секрет. */
function describeUploads(uploads: readonly FileUploadUrl[]): string {
  return uploads
    .map(
      (u) => `${u.target}:${u.fileName}:${u.source.kind}${"entryIndex" in u.source ? `#${u.source.entryIndex}` : ""}`,
    )
    .join(", ");
}

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/notes-file-upload-urls" });

  // Байты клиента по clientKey: SDK их не видит, их получит только uploadByUrls.
  const botBytes = await readSharedAssetBytes(BOT_NAME);
  const yellowBytes = await readSharedAssetBytes(YELLOW_NAME);
  const bytesByKey = new Map<string, Uint8Array>([
    [TEXT_NAME, TEXT_BYTES],
    [BOT_NAME, botBytes],
    [YELLOW_NAME, yellowBytes],
  ]);

  // Профиль-владелец заметки: берём первый Профиль текущего пользователя, без ручных ID.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Id заметки нужен до create: URL выдаются в puturl именно этой заметки, и файлы можно прикрепить только к ней.
  const noteId = client.notes.generateId(profileId);
  let noteCreated = false;

  try {
    // 1. URL для нового набора: только имена и типы, без байтов. clientKey связывает загрузку с байтами клиента.
    const createUrls = await client.notes.prepareFileUploadUrls(noteId, [
      { fileName: TEXT_NAME, contentType: TEXT_CONTENT_TYPE, clientKey: TEXT_NAME },
      { fileName: BOT_NAME, contentType: IMAGE_CONTENT_TYPE, clientKey: BOT_NAME },
    ]);
    console.log(`create uploads: ${describeUploads(createUrls.uploads)}; expiresAt ${createUrls.expiresAt}`);

    // Аватар заметки — отдельная копия первой картинки: SDK просит загрузить Bot.jpg второй раз в image/puturl.
    const imageUpload = createUrls.uploads.find((u) => u.target === FileUploadUrlTarget.Image);
    if (
      createUrls.uploads.length !== 3 ||
      createUrls.fragment.files.length !== 2 ||
      imageUpload?.source.kind !== FileUploadUrlSourceKind.Entry ||
      imageUpload.source.clientKey !== BOT_NAME ||
      createUrls.fragment.image?.id !== imageUpload.fileId
    ) {
      throw new Error("prepareFileUploadUrls(create): ожидаем два файла списка и копию аватара из Bot.jpg");
    }
    if (!createUrls.expiresAt || Date.parse(createUrls.expiresAt) <= Date.now()) {
      throw new Error("prepareFileUploadUrls(create): expiresAt должен быть в будущем");
    }

    // 2. Загрузка вне SDK. До неё create отклонил бы файлы (FileNotChecked): сервер проверяет хранилище при записи.
    await uploadByUrls(JSON.stringify(createUrls.uploads), bytesByKey);

    // 3. Сохранение тем же фрагментом, что вернул бы prepareAndUploadFiles.
    await client.notes.create({ ...noteDraft, id: noteId, ...createUrls.fragment }, { profileId });
    noteCreated = true;
    let current = await client.notes.get(noteId);
    console.log("create:", JSON.stringify(summarizeExampleResult(current)));
    assertFileNames(current, [TEXT_NAME, BOT_NAME], "notes-file-upload-urls/create");
    await assertFileInfoBytes(
      await client.notes.storage.getFileInfo(noteId, byName(current.files, TEXT_NAME).id ?? ""),
      TEXT_BYTES,
      "notes-file-upload-urls/text-create",
    );
    await assertFileInfoBytes(
      await client.notes.storage.getImageInfo(noteId),
      botBytes,
      "notes-file-upload-urls/image-create",
    );

    // 4. Картинка в конец: первая картинка не сменилась → одна загрузка списка, ключа image во фрагменте нет.
    const appendUrls = await client.notes.prepareFileUploadUrls(
      noteId,
      [...(current.files ?? []), { fileName: YELLOW_NAME, contentType: IMAGE_CONTENT_TYPE, clientKey: YELLOW_NAME }],
      { current },
    );
    console.log(`append uploads: ${describeUploads(appendUrls.uploads)}`);
    if (appendUrls.uploads.length !== 1 || "image" in appendUrls.fragment) {
      throw new Error("prepareFileUploadUrls(append): ожидаем одну загрузку списка и без ключа image");
    }
    const imageIdBeforeAppend = current.image?.id;
    await uploadByUrls(JSON.stringify(appendUrls.uploads), bytesByKey);
    await client.notes.patch(noteId, appendUrls.fragment);
    current = await client.notes.get(noteId);
    assertFileNames(current, [TEXT_NAME, BOT_NAME, YELLOW_NAME], "notes-file-upload-urls/append");
    if (current.image?.id !== imageIdBeforeAppend) {
      throw new Error("notes-file-upload-urls/append: аватар не должен был смениться");
    }

    // 5. Жёлтую картинку первой: она уже прикреплена, поэтому аватар — её копия. SDK не скачивает байты, а отдаёт
    // ссылку на скачивание (Copy); клиент сам скачивает файл и загружает копию в image/puturl.
    const reordered = [YELLOW_NAME, TEXT_NAME, BOT_NAME].map((name) => byName(current.files, name));
    const reorderUrls = await client.notes.prepareFileUploadUrls(noteId, reordered, { current });
    console.log(`reorder uploads: ${describeUploads(reorderUrls.uploads)}`);
    const [copyUpload] = reorderUrls.uploads;
    if (
      reorderUrls.uploads.length !== 1 ||
      copyUpload.target !== FileUploadUrlTarget.Image ||
      copyUpload.source.kind !== FileUploadUrlSourceKind.Copy
    ) {
      throw new Error("prepareFileUploadUrls(reorder): ожидаем одну Copy-загрузку аватара");
    }
    await uploadByUrls(JSON.stringify(reorderUrls.uploads), bytesByKey);
    await client.notes.patch(noteId, reorderUrls.fragment);
    current = await client.notes.get(noteId);
    assertFileNames(current, [YELLOW_NAME, TEXT_NAME, BOT_NAME], "notes-file-upload-urls/reorder");
    await assertFileInfoBytes(
      await client.notes.storage.getImageInfo(noteId),
      yellowBytes,
      "notes-file-upload-urls/image-reorder",
    );

    // 6. Только текст: картинок нет → image: null; загружать нечего, URL не выдаются.
    const textOnly = (current.files ?? []).filter((file) => !isImageFileName(file.fileName));
    const textOnlyUrls = await client.notes.prepareFileUploadUrls(noteId, textOnly, { current });
    if (textOnlyUrls.uploads.length !== 0 || textOnlyUrls.expiresAt !== null || textOnlyUrls.fragment.image !== null) {
      throw new Error("prepareFileUploadUrls(text only): ожидаем image: null без загрузок");
    }
    await client.notes.patch(noteId, textOnlyUrls.fragment);
    current = await client.notes.get(noteId);
    assertFileNames(current, [TEXT_NAME], "notes-file-upload-urls/text-only");
    if ((await client.notes.storage.getImageInfo(noteId)) !== null) {
      throw new Error("notes-file-upload-urls/text-only: аватар не снят");
    }
    console.log("notes-file-upload-urls/text-only: image null — OK");
  } finally {
    // Удаляем только заметку, создание которой подтверждено; ошибка очистки не скрывает исходную ошибку.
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
