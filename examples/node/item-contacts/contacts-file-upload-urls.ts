/**
 * Фото и аватар контакта загружает клиент: `client.contacts.prepareFileUploadUrls` → PUT по выданным URL → `create`.
 *
 * Пара к `prepareAndUploadFiles` без байтов в SDK. Пример показывает свой аватар (`options.avatar` — отдельная загрузка
 * с `entryIndex: null`, как «обрезанная» версия; вместо обрезки берётся другая картинка) и перевыпуск URL: пока файл
 * не загружен, `storage.getPhotoPutUrl` с тем же `fileId` выдаёт новый URL, а фрагмент DTO не меняется. В реальном
 * клиенте перевыпуск нужен, только когда истёк `urlExpiration` (около 50 минут); здесь он выполняется сразу.
 *
 * Загрузку выполняет функция `uploadByUrls` без SDK и без токена Torrow. После create пример сверяет байты `photos[0]`
 * и `image`, затем снимает фото и аватар (`{ photos: [], image: null }` без загрузок) и удаляет контакт.
 *
 * Сессия: `openExampleAuthSession` (`TorrowAuth.connect` / OTP) (см. `examples/node/_shared/README.md`).
 * @exampleMutates true
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  FileUploadUrlSourceKind,
  FileUploadUrlTarget,
  type ContactItemForCreateOrUpdate,
  type FileUploadUrl,
} from "@torrow/sdk-client";
import { assertFileInfoBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const BOT_NAME = "Bot.jpg";
const YELLOW_NAME = "Bot-yellow.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";

/** Литеральные поля контакта; `id`, `photos` и `image` добавляются из фрагмента `prepareFileUploadUrls`. */
const contactDraft: ContactItemForCreateOrUpdate = {
  name: "SDK contacts-file-upload-urls",
  firstName: "SDK contacts-file-upload-urls",
};

/**
 * Загрузка по выданным URL — то, что делает агент или другой клиент. Без SDK и без токена Torrow: только `fetch`,
 * presigned URL и заголовки из результата; `Authorization` не добавляется.
 * @param uploadsJson — загрузки, сериализованные как в ответе MCP-инструмента.
 * @param bytesByKey — байты клиента по `clientKey`.
 */
async function uploadByUrls(uploadsJson: string, bytesByKey: ReadonlyMap<string, Uint8Array>): Promise<void> {
  const uploads = JSON.parse(uploadsJson) as FileUploadUrl[];
  for (const upload of uploads) {
    // Копий прикреплённых файлов в этом сценарии нет: все байты — свои файлы клиента.
    const body =
      upload.source.kind === FileUploadUrlSourceKind.Entry ? bytesByKey.get(upload.source.clientKey ?? "") : undefined;
    if (!body) {
      throw new Error(`Нет байтов для ${upload.fileName}`);
    }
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

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/contacts-file-upload-urls" });

  // Байты клиента: оригинал фото и «обрезанный» аватар (другая картинка, чтобы различать их по байтам).
  const botBytes = await readSharedAssetBytes(BOT_NAME);
  const yellowBytes = await readSharedAssetBytes(YELLOW_NAME);
  const bytesByKey = new Map<string, Uint8Array>([
    [BOT_NAME, botBytes],
    [YELLOW_NAME, yellowBytes],
  ]);

  // Профиль-владелец контакта: берём первый Профиль текущего пользователя, без ручных ID.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Id контакта нужен до create: URL выдаются в puturl именно этого контакта.
  const contactId = client.contacts.generateId(profileId);
  let contactCreated = false;

  try {
    // 1. URL для фото и своего аватара: аватар — отдельная загрузка в image/puturl с entryIndex null.
    const urls = await client.contacts.prepareFileUploadUrls(
      contactId,
      { fileName: BOT_NAME, contentType: IMAGE_CONTENT_TYPE, clientKey: BOT_NAME },
      { avatar: { fileName: YELLOW_NAME, contentType: IMAGE_CONTENT_TYPE, clientKey: YELLOW_NAME } },
    );
    const photoUpload = urls.uploads.find((u) => u.target === FileUploadUrlTarget.List);
    const avatarUpload = urls.uploads.find((u) => u.target === FileUploadUrlTarget.Image);
    if (
      urls.uploads.length !== 2 ||
      !photoUpload ||
      avatarUpload?.source.kind !== FileUploadUrlSourceKind.Entry ||
      avatarUpload.source.entryIndex !== null ||
      urls.fragment.photos[0]?.id !== photoUpload.fileId ||
      urls.fragment.image?.id !== avatarUpload.fileId
    ) {
      throw new Error("prepareFileUploadUrls: ожидаем загрузку фото и отдельную загрузку своего аватара");
    }

    // 2. Перевыпуск URL фото до загрузки: тот же fileId, новый URL. Фрагмент DTO остаётся прежним, потому что
    // в нём только fileId. Сервер выдаёт новый URL, пока объект не загружен; после загрузки ответил бы FileAlreadyExists.
    const reissued = await client.contacts.storage.getPhotoPutUrl(contactId, photoUpload.fileId, {
      fileName: photoUpload.fileName,
    });
    if (!reissued.url || Date.parse(reissued.urlExpiration) <= Date.now()) {
      throw new Error("storage.getPhotoPutUrl(reissue): ожидаем новый действующий URL");
    }
    console.log(`reissue: photo URL перевыпущен для того же fileId, срок ${reissued.urlExpiration}`);
    const uploads = urls.uploads.map((u) =>
      u === photoUpload
        ? { ...u, request: { ...u.request, url: reissued.url }, urlExpiration: reissued.urlExpiration }
        : u,
    );

    // 3. Загрузка вне SDK: фото — по перевыпущенному URL, аватар — по исходному.
    await uploadByUrls(JSON.stringify(uploads), bytesByKey);

    // 4. Создать контакт фрагментом { photos, image }; сервер проверит, что оба файла уже в хранилище.
    await client.contacts.create({ ...contactDraft, id: contactId, ...urls.fragment }, { profileId });
    contactCreated = true;
    let current = await client.contacts.get(contactId);
    console.log("create:", JSON.stringify(summarizeExampleResult(current)));
    const photoId = current.photos?.[0]?.id;
    if (current.photos?.length !== 1 || photoId !== photoUpload.fileId) {
      throw new Error("contacts-file-upload-urls/create: ожидаем одну фотографию с fileId из фрагмента");
    }
    await assertFileInfoBytes(
      await client.contacts.storage.getPhotoInfo(contactId, photoId),
      botBytes,
      "contacts-file-upload-urls/photo",
    );
    await assertFileInfoBytes(
      await client.contacts.storage.getImageInfo(contactId),
      yellowBytes,
      "contacts-file-upload-urls/image",
    );

    // 5. Снять фото и аватар: пустой набор → { photos: [], image: null }; загружать нечего, URL не выдаются.
    const removed = await client.contacts.prepareFileUploadUrls(contactId, null, { current });
    if (removed.uploads.length !== 0 || removed.fragment.photos.length !== 0 || removed.fragment.image !== null) {
      throw new Error("prepareFileUploadUrls(remove): ожидаем { photos: [], image: null } без загрузок");
    }
    await client.contacts.patch(contactId, removed.fragment);
    current = await client.contacts.get(contactId);
    if ((current.photos ?? []).length !== 0 || (await client.contacts.storage.getImageInfo(contactId)) !== null) {
      throw new Error("contacts-file-upload-urls/remove: фото или аватар не сняты");
    }
    console.log("contacts-file-upload-urls/remove: photos [] и image null — OK");
  } finally {
    // Удаляем только контакт, создание которого подтверждено; ошибка очистки не скрывает исходную ошибку.
    if (contactCreated) {
      try {
        const deletedCount = await client.contacts.delete(contactId);
        console.log(`cleanup delete: removed ${deletedCount} item(s)`);
      } catch (error) {
        console.error(`cleanup contact ${contactId}:`, error);
      }
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
