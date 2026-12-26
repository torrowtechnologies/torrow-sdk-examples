/**
 * Аватар услуги загружает клиент: `client.services.prepareFileUploadUrls` → PUT по выданному URL → `create` / `patch`.
 *
 * Домен без списка: набор — не больше одного файла, и он сам становится `image`. Пример сначала показывает, что будет,
 * если сохранить услугу до загрузки: сервер проверяет файл в хранилище и отклоняет create целиком (`FileNotChecked`),
 * ничего не создав, — после загрузки тот же create с тем же фрагментом проходит. Затем аватар заменяется и снимается
 * (`{ image: null }` без загрузок). После каждого шага пример сверяет байты `image`, в конце удаляет услугу.
 *
 * Загрузку выполняет функция `uploadByUrls` без SDK и без токена Torrow.
 * Сессия: `openExampleAuthSession` (`TorrowAuth.connect` / OTP) (см. `examples/node/_shared/README.md`).
 * @exampleMutates true
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";
import {
  FileUploadUrlSourceKind,
  FileUploadUrlTarget,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  type FileUploadUrl,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { assertFileInfoBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const BOT_NAME = "Bot.jpg";
const YELLOW_NAME = "Bot-yellow.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";

/** Код API `FileNotChecked` (FunctionalBusinessLogicLayer, 211268): файл записи не найден в хранилище. */
const FILE_NOT_CHECKED_API_CODE = "211268";

/** Литеральные поля услуги; `id` и `image` добавляются из фрагмента `prepareFileUploadUrls`. */
const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK services-file-upload-urls",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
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
    // У домена без списка копий нет: единственный файл — свой файл клиента.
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

/** Проверяет, что URL выдан на один новый аватар и он же стоит во фрагменте. */
function assertSingleImageUpload(
  uploads: readonly FileUploadUrl[],
  imageId: string | undefined,
  context: string,
): void {
  const [upload] = uploads;
  if (
    uploads.length !== 1 ||
    upload.target !== FileUploadUrlTarget.Image ||
    upload.source.kind !== FileUploadUrlSourceKind.Entry ||
    upload.source.entryIndex !== 0 ||
    upload.fileId !== imageId
  ) {
    throw new Error(`${context}: ожидаем одну загрузку image с entryIndex 0`);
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
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/services-file-upload-urls" });

  // Байты клиента по clientKey: SDK их не видит.
  const botBytes = await readSharedAssetBytes(BOT_NAME);
  const yellowBytes = await readSharedAssetBytes(YELLOW_NAME);
  const bytesByKey = new Map<string, Uint8Array>([
    [BOT_NAME, botBytes],
    [YELLOW_NAME, yellowBytes],
  ]);

  // Профиль-владелец услуги: берём первый Профиль текущего пользователя, без ручных ID.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Id услуги нужен до create: URL выдаётся в image/puturl именно этой услуги.
  const serviceId = client.services.generateId(profileId);

  // Услуга могла появиться при отказанном create (неизвестный исход): тогда её тоже нужно удалить.
  let serviceMayExist = false;

  try {
    // 1. URL для аватара: один файл сам становится image.
    const createUrls = await client.services.prepareFileUploadUrls(serviceId, {
      fileName: BOT_NAME,
      contentType: IMAGE_CONTENT_TYPE,
      clientKey: BOT_NAME,
    });
    assertSingleImageUpload(createUrls.uploads, createUrls.fragment.image?.id, "prepareFileUploadUrls(create)");

    // 2. Create до загрузки: сервер проверяет файл в хранилище ещё до записи услуги и отклоняет запрос целиком.
    let refusal: unknown;
    try {
      serviceMayExist = true;
      await client.services.create({ ...serviceDraft, id: serviceId, ...createUrls.fragment }, { profileId });
    } catch (error) {
      refusal = error;
    }

    // Сервер отвечает HTTP 500 без известного имени ошибки → ServerFailure;
    // сам отказ узнаётся по коду сервера.
    if (
      !(refusal instanceof TorrowSdkError) ||
      refusal.category !== TorrowSdkErrorCategory.ServerFailure ||
      refusal.http?.apiCode !== FILE_NOT_CHECKED_API_CODE
    ) {
      throw refusal ?? new Error("services-file-upload-urls: create до загрузки должен быть отклонён");
    }
    console.log(
      "create до загрузки отклонён:",
      JSON.stringify({ category: refusal.category, status: refusal.http.status, apiCode: refusal.http.apiCode }),
    );

    // Отказ HTTP — не доказательство отсутствия записи: проверяем состояние отдельным чтением, а не повторяем вслепую.
    const leftover = await client.services.get(serviceId).then(
      () => true,
      (error: unknown) => {
        if (error instanceof TorrowSdkError && error.http?.status === 404) {
          return false;
        }
        throw error;
      },
    );
    if (leftover) {
      throw new Error("services-file-upload-urls: отказанный create не должен был создать услугу");
    }
    serviceMayExist = false;
    console.log("services-file-upload-urls: после отказа услуги нет — OK");

    // 3. Загрузить и повторить тот же create с тем же фрагментом: файл уже в хранилище.
    await uploadByUrls(JSON.stringify(createUrls.uploads), bytesByKey);
    serviceMayExist = true;
    await client.services.create({ ...serviceDraft, id: serviceId, ...createUrls.fragment }, { profileId });
    let current = await client.services.get(serviceId);
    console.log("create:", JSON.stringify(summarizeExampleResult(current)));
    await assertFileInfoBytes(
      await client.services.storage.getImageInfo(serviceId),
      botBytes,
      "services-file-upload-urls/image-create",
    );

    // 4. Заменить: новый файл с current → новая загрузка image и patch.
    const replaceUrls = await client.services.prepareFileUploadUrls(
      serviceId,
      { fileName: YELLOW_NAME, contentType: IMAGE_CONTENT_TYPE, clientKey: YELLOW_NAME },
      { current },
    );
    assertSingleImageUpload(
      replaceUrls.uploads,
      replaceUrls.fragment.image?.id ?? undefined,
      "prepareFileUploadUrls(replace)",
    );
    await uploadByUrls(JSON.stringify(replaceUrls.uploads), bytesByKey);
    await client.services.patch(serviceId, replaceUrls.fragment);
    current = await client.services.get(serviceId);
    await assertFileInfoBytes(
      await client.services.storage.getImageInfo(serviceId),
      yellowBytes,
      "services-file-upload-urls/image-replace",
    );

    // 5. Снять: пустой набор при current.image → { image: null }; загружать нечего, URL не выдаются.
    const removeUrls = await client.services.prepareFileUploadUrls(serviceId, null, { current });
    if (removeUrls.uploads.length !== 0 || removeUrls.fragment.image !== null || removeUrls.expiresAt !== null) {
      throw new Error("prepareFileUploadUrls(remove): ожидаем { image: null } без загрузок");
    }
    await client.services.patch(serviceId, removeUrls.fragment);
    if ((await client.services.storage.getImageInfo(serviceId)) !== null) {
      throw new Error("services-file-upload-urls/remove: аватар не снят");
    }
    console.log("services-file-upload-urls/remove: image null — OK");
  } finally {
    // Удаляем услугу, если она могла быть создана; ошибка очистки не скрывает исходную ошибку.
    if (serviceMayExist) {
      try {
        const deletedCount = await client.services.delete(serviceId);
        console.log(`cleanup delete: removed ${deletedCount} item(s)`);
      } catch (error) {
        console.error(`cleanup service ${serviceId}:`, error);
      }
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
