/**
 * Низкоуровнево (`storage`): Создаёт временную программу и карту, проверяет четыре области изображений, затем удаляет элементы.
 * Сначала демонстрирует штатный null, затем загружает разные Bot.jpg и Bot-yellow.jpg.
 * Getters читают только metadata; скачивание и сравнение байтов выполняет сам пример отдельно.
 * Низкоуровневый пример `client.loyalty.cards.storage` / `client.loyalty.systems.storage`. Основной путь
 * установки аватара — `client.<domain>.prepareAndUploadFiles` (+ create/patch); аватар карты — картинка её программы.
 * @exampleMutates true
 */
import {
  ItemContentType,
  AnyoneAccess,
  LoyaltyCardIssueType,
  LoyaltyCardUpdateKeyInformation,
  LoyaltyCardUpdateNonKeyInformation,
  InformationFieldType,
  type FileInfo,
  type LoyaltySystemItemForCreateOrUpdate,
  TorrowSdkError,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { assertBytesEqual, downloadBytes, readSharedAssetBytes } from "../_shared/file-utils.js";

const IMAGE_NAME = "Bot.jpg";
const SUBSCRIPTION_IMAGE_NAME = "Bot-yellow.jpg";
const SUBSCRIPTION_NAME = "SDK images initial subscription";

/** Локальная ошибка проверки: сообщение не содержит ответа сервера или presigned URL. */
class ImageScenarioError extends Error {}

/** Печатает только безопасные сведения; отсутствие URL не означает отсутствия файла. */
function reportImage(label: string, image: FileInfo | null): void {
  if (image === null) {
    console.log(`${label}: изображение отсутствует — штатный null.`);

    return;
  }

  console.log(label, {
    fileId: image.id ?? null,
    fileName: image.fileName ?? null,
    urlExpiration: image.urlExpiration ?? null,
  });
  if (!image.url) {
    console.log("URL отсутствует; metadata получены, скачивать нечего.");
  } else if (!image.urlExpiration) {
    console.log("URL предоставлен без срока действия; пригодность проверит отдельное скачивание.");
  } else if (!Number.isFinite(image.urlExpiration.getTime())) {
    console.log("Срок действия URL некорректен; пригодность URL не подтверждена.");
  } else if (image.urlExpiration.getTime() <= Date.now()) {
    console.log("URL просрочен; пример не следует refreshUrl и не повторяет getter автоматически.");
  } else {
    console.log("URL ещё не истёк по metadata; байты проверяются отдельно.");
  }
}

/** Проверяет штатное отсутствие без последующего доступа к полям или попыток исправления данных. */
function verifyAbsent(label: string, image: FileInfo | null): void {
  reportImage(label, image);
  if (image !== null) {
    throw new ImageScenarioError(`${label}: ожидался null.`);
  }
}

/** Проверяет выбранный файл и отдельно скачивает байты; getter сам этого не делает. */
async function verifyImage(
  label: string,
  image: FileInfo | null,
  expectedId: string,
  expectedBytes: Uint8Array,
): Promise<void> {
  reportImage(label, image);
  if (image?.id !== expectedId || !image.url) {
    throw new ImageScenarioError(`${label}: ожидался нужный файл с download URL.`);
  }
  if (image.urlExpiration && !(image.urlExpiration.getTime() > Date.now())) {
    throw new ImageScenarioError(`${label}: URL просрочен или имеет некорректный срок действия.`);
  }
  const downloaded = await downloadBytes(image.url);
  assertBytesEqual(expectedBytes, downloaded, label);
  console.log(`${label}: ID и ${downloaded.length} байтов — OK.`);
}

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/loyalty-cards-storage-images-read",
  });

  // Профиль берётся из сессии; ID временных элементов и файлов не нужно подставлять вручную.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new ImageScenarioError("Для создания временной программы нужен профиль пользователя.");
  }
  const imageBytes = await readSharedAssetBytes(IMAGE_NAME);
  const subscriptionBytes = await readSharedAssetBytes(SUBSCRIPTION_IMAGE_NAME);
  if (imageBytes.length === subscriptionBytes.length && imageBytes.every((byte, i) => byte === subscriptionBytes[i])) {
    throw new ImageScenarioError("Assets аватара и подписки должны различаться байтами.");
  }
  const preparedSystemId = client.loyalty.systems.generateId(profileId);
  const imageId = client.loyalty.systems.storage.generateFileId(preparedSystemId);
  const subscriptionImageId = client.loyalty.systems.storage.generateFileId(preparedSystemId);
  const missingSubscriptionId = client.loyalty.systems.storage.generateFileId(preparedSystemId);
  if (imageId === subscriptionImageId) {
    throw new ImageScenarioError("Для аватара и подписки нужны разные file ID.");
  }
  const draft: LoyaltySystemItemForCreateOrUpdate = {
    id: preparedSystemId,
    name: "SDK loyalty-cards-storage-images-read (temp)",
    loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
    loyaltyCardAnyoneAccess: AnyoneAccess.Read,
    loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyDisallowed,
    loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyDisallowed,
    initialSubscription: {
      name: SUBSCRIPTION_NAME,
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

  let systemId: string | undefined;
  let cardId: string | undefined;
  let systemCreateAttempted = false;
  let cardIssueUnknown = false;
  let primaryFailed = false;
  let primaryError: unknown;
  try {
    // 1. Пустые изображения проверяем на своей программе до upload, не меняя существующие данные.
    systemCreateAttempted = true;
    const created = await client.loyalty.systems.create(draft, { profileId });
    if (created.id !== preparedSystemId) {
      throw new ImageScenarioError("create: ID подтверждённой программы не совпадает с отправленным.");
    }
    systemId = created.id;
    console.log("Создана временная программа:", systemId);
    console.log("Без изображений: каждый getter выполняет один GET и возвращает null.");
    verifyAbsent("Аватар до загрузки", await client.loyalty.systems.storage.getImageInfo(systemId));
    verifyAbsent(
      "Начальная подписка до загрузки",
      await client.loyalty.systems.storage.getInitialSubscriptionImageInfo(systemId),
    );

    // 2. Загружаем два разных файла и связываем их только с программой; карта ещё не выпущена.
    await client.loyalty.systems.storage.uploadImage(
      systemId,
      { body: imageBytes, fileName: IMAGE_NAME, contentType: "image/jpeg" },
      { fileId: imageId },
    );
    await client.loyalty.systems.storage.uploadImage(
      systemId,
      { body: subscriptionBytes, fileName: SUBSCRIPTION_IMAGE_NAME, contentType: "image/jpeg" },
      { fileId: subscriptionImageId },
    );
    await client.loyalty.systems.patch(systemId, {
      image: { id: imageId },

      // initialSubscription заменяется целиком: сохраняем настройки шаблона, добавляя изображение.
      initialSubscription: {
        ...draft.initialSubscription,
        image: { id: subscriptionImageId },
      },
    });

    // 3. Выдача карты переносит начальную подписку. Root update карты не используется.
    // Ошибка после отправки не доказывает отсутствие карты: запрещаем cascade до подтверждённого cleanup.
    cardIssueUnknown = true;
    const issued = await client.loyalty.systems.createLoyaltyCard(systemId, {
      profileId,
      basisItemId: null,
      contactInformation: {
        fields: [
          {
            participationFieldType: InformationFieldType.FullName,
            value: "SDK Images Holder",
            name: "FullName",
          },
        ],
      },
    });
    if (!issued.id) {
      throw new ImageScenarioError("createLoyaltyCard: в ответе нет ID карты.");
    }
    cardId = issued.id;
    cardIssueUnknown = false;
    console.log("Создана временная карта:", cardId);

    // Дополнительный GET нужен примеру для выбора subscriptionId, а не для работы getter.
    const card = await client.loyalty.cards.get(cardId, {
      includeChildItemStats: false,
      includeBalance: false,
    });
    if (
      card.id !== cardId ||
      card.loyaltySystemId !== systemId ||
      card.personalInfo?.itemContentType !== ItemContentType.Full
    ) {
      throw new ImageScenarioError("Ожидалась Full-карта созданной программы.");
    }
    const matching = card.subscriptions?.filter((entry) => entry.name === SUBSCRIPTION_NAME) ?? [];
    if (matching.length !== 1) {
      throw new ImageScenarioError("Ожидалась единственная подписка начального шаблона.");
    }
    const selected = matching[0];
    const subscriptionId = selected?.subscriptionId;
    const issuedImageId = selected?.image?.id;
    if (!subscriptionId || !issuedImageId || issuedImageId === imageId) {
      throw new ImageScenarioError("Подписке нужны собственные subscriptionId и image.id, отличный от аватара.");
    }

    // 4. Каждый вызов — независимый снимок. Несовпадение останавливает пример без retry или перезаписи.
    console.log("Аватар программы: два GET при наличии файла; остальные три getter — по одному Full GET.");
    await verifyImage(
      "Аватар программы",
      await client.loyalty.systems.storage.getImageInfo(systemId),
      imageId,
      imageBytes,
    );
    await verifyImage(
      "Наследуемый аватар карты",
      await client.loyalty.cards.storage.getImageInfo(cardId),
      imageId,
      imageBytes,
    );
    await verifyImage(
      "Начальная подписка программы",
      await client.loyalty.systems.storage.getInitialSubscriptionImageInfo(systemId),
      subscriptionImageId,
      subscriptionBytes,
    );

    // При выпуске backend может скопировать файл: ID шаблона и выданного файла не обязаны совпадать.
    console.log("Чтение выбранной подписки:", subscriptionId);
    await verifyImage(
      "Выбранная подписка карты",
      await client.loyalty.cards.storage.getSubscriptionImageInfo(cardId, subscriptionId),
      issuedImageId,
      subscriptionBytes,
    );

    // 5. Отсутствующий ID задаётся явно и проверяется по снимку, а не выбирается первым в коллекции.
    if (card.subscriptions?.some((entry) => entry.subscriptionId === missingSubscriptionId)) {
      throw new ImageScenarioError("Демонстрационный отсутствующий subscriptionId неожиданно занят.");
    }
    console.log("Отсутствующая подписка: ещё один GET карты и штатный null.");
    verifyAbsent(
      "Отсутствующая подписка",
      await client.loyalty.cards.storage.getSubscriptionImageInfo(cardId, missingSubscriptionId),
    );
  } catch (error: unknown) {
    primaryFailed = true;
    primaryError = error;
  }

  // 6. Удаляем только подтверждённые временные элементы: карту раньше программы.
  let cardCleanupConfirmed = !cardIssueUnknown;
  if (cardId) {
    cardCleanupConfirmed = false;
    try {
      const count = await client.loyalty.cards.delete(cardId, {
        cascade: true,
        withPinnedItems: false,
      });
      if (count < 1) {
        throw new ImageScenarioError("Удаление временной карты не подтверждено.");
      }
      cardCleanupConfirmed = true;
      console.log("Временная карта удалена.");
    } catch (cleanupError: unknown) {
      console.error(`Удаление карты не подтверждено; проверьте cardId=${cardId}, systemId=${systemId}. Повтора нет.`);
      if (!primaryFailed) {
        throw cleanupError;
      }
    }
  }
  if (systemId && cardCleanupConfirmed) {
    try {
      const count = await client.loyalty.systems.delete(systemId, {
        cascade: true,
        withPinnedItems: false,
      });
      if (count < 1) {
        throw new ImageScenarioError("Удаление временной программы не подтверждено.");
      }
      console.log("Временная программа удалена.");
    } catch (cleanupError: unknown) {
      console.error(`Удаление программы не подтверждено; проверьте systemId=${systemId}. Повтора нет.`);
      if (!primaryFailed) {
        throw cleanupError;
      }
    }
  } else if (systemId) {
    console.error(`Программа сохранена: проверьте карты systemId=${systemId} перед любым удалением или повтором.`);
  } else if (systemCreateAttempted) {
    console.error(`Исход create неизвестен; проверьте systemId=${preparedSystemId}. Автоматического delete/retry нет.`);
  }
  if (primaryFailed) {
    throw primaryError;
  }
  console.log("loyalty-cards-storage-images-read: четыре области изображений, null и cleanup — OK.");
}

void main().catch((cause: unknown) => {
  console.error("loyalty-cards-storage-images-read — FAILED");
  console.error(
    cause instanceof TorrowSdkError
      ? cause.toJSON()
      : cause instanceof ImageScenarioError
        ? cause.message
        : "Сценарий остановлен; проверьте последний этап.",
  );
  process.exitCode = 1;
});
