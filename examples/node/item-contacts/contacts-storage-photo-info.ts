/**
 * Низкоуровнево (`storage`): Временный контакт: выбранная фотография, штатный null и проверка байтов.
 * Все ID получаются внутри сценария; env используется только для сессии/auth.
 * Низкоуровневый пример `client.contacts.storage`. Основной путь установки аватара и набора файлов —
 * `client.contacts.prepareAndUploadFiles` (+ create/patch); здесь показан отдельный эндпоинт одного файла.
 * @exampleMutates true
 */
import { type ContactItemForCreateOrUpdate, TorrowSdkError } from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { assertBytesEqual, downloadBytes, readSharedAssetBytes } from "../_shared/file-utils.js";

/** Только статические данные; ID и файловая связь добавляются после получения ответов SDK. */
const draft: ContactItemForCreateOrUpdate = {
  name: "SDK optional photo (temp)",
  firstName: "SDK",
  lastName: "Metadata",
};
const FILE_NAME = "Bot.jpg";

/** Локальная ошибка сценария с безопасным сообщением. */
class ImageScenarioError extends Error {}

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/contacts-storage-photo-info",
  });

  // 1. Профиль текущей сессии и уникальные ID получаем через SDK, без ручной подготовки элементов.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new ImageScenarioError("Нужен профиль текущего пользователя.");
  }
  const itemId = client.contacts.generateId(profileId);
  const fileId = client.contacts.storage.generateFileId(itemId);
  const bytes = await readSharedAssetBytes(FILE_NAME);
  let createAttempted = false;
  let createConfirmed = false;
  let primaryFailed = false;
  let primaryError: unknown;
  try {
    // 2. Сначала создаём пустой элемент: загружать файл до подтверждения create не требуется.
    createAttempted = true;
    const created = await client.contacts.create(
      {
        ...draft,
        id: itemId,
      },
      { profileId },
    );
    if (created.id !== itemId) {
      throw new ImageScenarioError("create не подтвердил ожидаемый ID временного элемента.");
    }
    createConfirmed = true;
    console.log("Создан временный элемент:", itemId);

    // 3. Полная карточка пока не содержит нужной связи; getter возвращает null без metadata GET.
    const absent = await client.contacts.storage.getPhotoInfo(itemId, fileId);
    if (absent !== null) {
      throw new ImageScenarioError("До загрузки ожидался штатный null.");
    }
    console.log("Изображение отсутствует — null, один GET: OK.");

    // 4. Загружаем свой файл и связываем только нужную область своего временного элемента.
    // storage.uploadPhoto: puturl в элементе itemId + PUT байтов; fileId сгенерирован в его шарде.
    await client.contacts.storage.uploadPhoto(
      itemId,
      { body: bytes, fileName: FILE_NAME, contentType: "image/jpeg" },
      { fileId },
    );
    await client.contacts.patch(itemId, {
      photos: [{ id: fileId }],
    });

    // 5. Getter выполняет два GET при наличии, один при отсутствии; сам не скачивает байты и не следует refreshUrl.
    const info = await client.contacts.storage.getPhotoInfo(itemId, fileId);
    if (info?.id !== fileId || !info.url) {
      throw new ImageScenarioError("Ожидался выбранный загруженный файл с download URL.");
    }
    console.log("Выбранный файл:", {
      fileId: info.id,
      urlExpiration: info.urlExpiration ?? null,
    });
    if (info.urlExpiration && !(info.urlExpiration.getTime() > Date.now())) {
      throw new ImageScenarioError("URL просрочен или его срок некорректен; автоматического refresh/retry нет.");
    }

    // Явное скачивание — проверка примера, отдельная от metadata getter.
    const downloaded = await downloadBytes(info.url);
    assertBytesEqual(bytes, downloaded, "contacts-storage-photo-info");
    console.log("Metadata и скачанные байты совпали: OK.");
  } catch (error: unknown) {
    primaryFailed = true;
    primaryError = error;
  }

  // 6. Только подтверждённый create разрешает удаление; ошибка cleanup не скрывает исходную.
  if (createConfirmed) {
    try {
      const count = await client.contacts.delete(itemId);
      if (count !== 1) {
        throw new ImageScenarioError("Удаление временного элемента не подтверждено.");
      }
      console.log("Временный элемент удалён.");
    } catch (cleanupError: unknown) {
      console.error(`Cleanup не подтверждён; проверьте itemId=${itemId}. Повтора нет.`);
      if (!primaryFailed) {
        throw cleanupError;
      }
    }
  } else if (createAttempted) {
    console.error(`Исход create неизвестен; проверьте itemId=${itemId}. Автоматического delete/retry нет.`);
  }
  if (primaryFailed) {
    throw primaryError;
  }
  console.log("contacts-storage-photo-info: проверки и cleanup — OK.");
}

void main().catch((cause: unknown) => {
  console.error("contacts-storage-photo-info — FAILED");
  console.error(
    cause instanceof TorrowSdkError
      ? cause.toJSON()
      : cause instanceof ImageScenarioError
        ? cause.message
        : "Сценарий остановлен; проверьте последний этап.",
  );
  process.exitCode = 1;
});
