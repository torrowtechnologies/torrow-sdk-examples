/**
 * Низкоуровнево (`storage`): Временная программа: null, изображение начальной подписки и проверка его байтов.
 * Все ID получаются внутри сценария; env используется только для сессии/auth.
 * Низкоуровневый пример `client.loyalty.cards.storage` / `client.loyalty.systems.storage`. Основной путь
 * установки аватара — `client.<domain>.prepareAndUploadFiles` (+ create/patch); аватар карты — картинка её программы.
 * @exampleMutates true
 */
import {
  AnyoneAccess,
  LoyaltyCardIssueType,
  LoyaltyCardUpdateKeyInformation,
  LoyaltyCardUpdateNonKeyInformation,
  type LoyaltySystemItemForCreateOrUpdate,
  TorrowSdkError,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { assertBytesEqual, downloadBytes, readSharedAssetBytes } from "../_shared/file-utils.js";

/** Только статические данные; ID и файловая связь добавляются после получения ответов SDK. */
const draft: LoyaltySystemItemForCreateOrUpdate = {
  name: "SDK metadata (temp)",
  loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
  loyaltyCardAnyoneAccess: AnyoneAccess.Read,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyDisallowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyDisallowed,
  initialSubscription: {
    name: "SDK metadata subscription",
    usagePeriod: 30,
    transactionValues: [
      {
        product: 1,
        amount: 10,
      },
    ],
  },
  accountingProductNames: [
    {
      productId: 1,
      name: {
        languageMessageList: [
          {
            default: true,
            languageList: ["ru"],
            text: "SDK product 1",
          },
        ],
      },
    },
  ],
};
const FILE_NAME = "Bot.jpg";

/** Локальная ошибка сценария с безопасным сообщением. */
class ImageScenarioError extends Error {}

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/loyalty-systems-storage-initial-subscription-image-info",
  });

  // 1. Профиль текущей сессии и уникальные ID получаем через SDK, без ручной подготовки элементов.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new ImageScenarioError("Нужен профиль текущего пользователя.");
  }
  const itemId = client.loyalty.systems.generateId(profileId);
  const fileId = client.loyalty.systems.storage.generateFileId(itemId);
  const bytes = await readSharedAssetBytes(FILE_NAME);
  let createAttempted = false;
  let createConfirmed = false;
  let primaryFailed = false;
  let primaryError: unknown;
  try {
    // 2. Сначала создаём пустой элемент: загружать файл до подтверждения create не требуется.
    createAttempted = true;
    const created = await client.loyalty.systems.create(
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
    const absent = await client.loyalty.systems.storage.getInitialSubscriptionImageInfo(itemId);
    if (absent !== null) {
      throw new ImageScenarioError("До загрузки ожидался штатный null.");
    }
    console.log("Изображение отсутствует — null, один GET: OK.");

    // 4. Загружаем свой файл и связываем только нужную область своего временного элемента.
    await client.loyalty.systems.storage.uploadImage(
      itemId,
      { body: bytes, fileName: FILE_NAME, contentType: "image/jpeg" },
      { fileId: fileId },
    );
    await client.loyalty.systems.patch(itemId, {
      initialSubscription: {
        ...draft.initialSubscription,
        image: { id: fileId },
      },
    });

    // 5. Getter выполняет один GET Full-программы; сам не скачивает байты и не следует refreshUrl.
    const info = await client.loyalty.systems.storage.getInitialSubscriptionImageInfo(itemId);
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
    assertBytesEqual(bytes, downloaded, "loyalty-systems-storage-initial-subscription-image-info");
    console.log("Metadata и скачанные байты совпали: OK.");
  } catch (error: unknown) {
    primaryFailed = true;
    primaryError = error;
  }

  // 6. Только подтверждённый create разрешает удаление; ошибка cleanup не скрывает исходную.
  if (createConfirmed) {
    try {
      const count = await client.loyalty.systems.delete(itemId);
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
  console.log("loyalty-systems-storage-initial-subscription-image-info: проверки и cleanup — OK.");
}

void main().catch((cause: unknown) => {
  console.error("loyalty-systems-storage-initial-subscription-image-info — FAILED");
  console.error(
    cause instanceof TorrowSdkError
      ? cause.toJSON()
      : cause instanceof ImageScenarioError
        ? cause.message
        : "Сценарий остановлен; проверьте последний этап.",
  );
  process.exitCode = 1;
});
