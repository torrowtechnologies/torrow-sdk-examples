/**
 * создание контакта — `client.contacts.create` → сверка → cleanup `delete`.
 *
 * **Сессия / bearer:** см. **`examples/node/_shared/README.md`**.
 * С **`Bot.jpg`** через **`client.contacts.prepareAndUploadFiles`**: фото уходит в **`photos`** (`.../photo/puturl`),
 * а аватар **`image`** — отдельная копия первой фотографии (`.../image/puturl`); затем create с фрагментом
 * `{ photos, image }` в теле (как в приложении Torrow). Сценарий замены и обрезки — **`contacts-avatar.ts`**.
 *
 * **`image`** — как правило сжатое маленькое изображение для списков, карточек и иконок.
 * **`photos`** (у контактов) и **`files`** (у заметок) — полноразмерные качественные вложения.
 *
 * Тело — минимальное, с которым стабильно проходит шлюз (без `meta`, `personalInfo` с `operationList`,
 * пустых массивов, `contactProperties`; **`visitCard.fields`** дополняет SDK до трёх слотов).
 * `profiles.list` → первый профиль для query `create`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { PublicityType, type ContactItemForCreateOrUpdate } from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { assertFileInfoBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const IMAGE_NAME = "Bot.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";
const CONTACT_PUBLICITY_TYPE = PublicityType.Link;

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/contacts-create",
  });

  // Чтение тестового изображения из examples/node/_shared
  const imageBytes = await readSharedAssetBytes(IMAGE_NAME);

  // Получение профиля пользователя (query `profileId` для create и генерации id)
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Id контакта — заранее: файлы загружаются в puturl именно этого контакта (create с `{ id }` в теле, как в приложении Torrow).
  const contactId = client.contacts.generateId(profileId);

  // prepareAndUploadFiles загружает Bot.jpg в photos и отдельную копию в image; контакт он не сохраняет.
  // Если create ниже не удастся, загруженные файлы останутся непривязанными (SDK их не удаляет).
  const media = await client.contacts.prepareAndUploadFiles(contactId, {
    body: imageBytes,
    fileName: IMAGE_NAME,
    contentType: IMAGE_CONTENT_TYPE,
  });
  const photoId = media.photos[0]?.id;
  if (!photoId || !media.image) {
    throw new Error("prepareAndUploadFiles: ожидаем одну фотографию и копию аватара");
  }
  console.log("prepareAndUploadFiles:", JSON.stringify(media));

  const draft: ContactItemForCreateOrUpdate = {
    name: "Пример контакта (SDK example)",
    firstName: "Пример контакта (SDK example)",
    id: contactId,
    ...media,
  };
  let createConfirmed = false;
  let primaryFailed = false;
  let primaryError: unknown;

  try {
    // Создание контакта с уже загруженными image и photos; только успешный ответ разрешает cleanup item.
    const created = await client.contacts.create(draft, {
      profileId,
      publicityType: CONTACT_PUBLICITY_TYPE,
    });
    createConfirmed = true;
    console.log("create:", JSON.stringify(summarizeExampleResult(created)));

    // Чтение контакта и сверка полей с телом create.
    const read = await client.contacts.get(contactId);
    console.log("get:", JSON.stringify(summarizeExampleResult(read)));

    assertExampleDraftSubtreeMatchesRead(draft, read, { context: "contacts-create" });
    if (read.publicityType !== CONTACT_PUBLICITY_TYPE) {
      throw new Error(
        `contacts-create: ожидалась публичность ${CONTACT_PUBLICITY_TYPE}, получено ${String(read.publicityType)}`,
      );
    }

    // Проверка image и photos: скачивание по storage.get*Info и сравнение с исходными байтами.
    await assertFileInfoBytes(
      await client.contacts.storage.getImageInfo(contactId),
      imageBytes,
      "contacts-create/image-upload-vs-download",
    );
    await assertFileInfoBytes(
      await client.contacts.storage.getPhotoInfo(contactId, photoId),
      imageBytes,
      "contacts-create/photo-upload-vs-download",
    );

    console.log(`Контакт создан и прочитан успешно с publicityType=${CONTACT_PUBLICITY_TYPE}`);
  } catch (error: unknown) {
    primaryFailed = true;
    primaryError = error;
  }

  // Не удаляем контакт при неопределённом исходе create; cleanup-error не скрывает первичную ошибку.
  if (createConfirmed) {
    try {
      const deletedCount = await client.contacts.delete(contactId);
      console.log(`cleanup delete: removed ${deletedCount} item(s)`);
    } catch (cleanupError: unknown) {
      console.error(`cleanup контакта не подтверждён; проверьте contactId=${contactId}. Повтора нет.`);
      if (!primaryFailed) {
        throw cleanupError;
      }
    }
  }

  if (primaryFailed) {
    throw primaryError;
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
