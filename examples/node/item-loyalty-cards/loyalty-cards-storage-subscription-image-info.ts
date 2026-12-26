/**
 * Низкоуровнево (`storage`): Временная карта: изображение выбранной подписки, штатный null и проверка байтов.
 * Все элементы и ID подготавливаются внутри примера; карта удаляется раньше программы.
 * Низкоуровневый пример `client.loyalty.cards.storage` / `client.loyalty.systems.storage`. Основной путь
 * установки аватара — `client.<domain>.prepareAndUploadFiles` (+ create/patch); аватар карты — картинка её программы.
 * @exampleMutates true
 */
import {
  AnyoneAccess,
  LoyaltyCardIssueType,
  LoyaltyCardUpdateKeyInformation,
  LoyaltyCardUpdateNonKeyInformation,
  InformationFieldType,
  type LoyaltySystemItemForCreateOrUpdate,
  TorrowSdkError,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { assertBytesEqual, downloadBytes, readSharedAssetBytes } from "../_shared/file-utils.js";

const FILE_NAME = "Bot.jpg";
/** Настройки будущего выпуска; image добавляется только после upload. */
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

/** Локальная ошибка сценария с безопасным сообщением. */
class ImageScenarioError extends Error {}

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/loyalty-cards-storage-subscription-image-info",
  });

  // 1. Профиль текущей сессии и уникальные ID получаем из SDK.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new ImageScenarioError("Нужен профиль текущего пользователя.");
  }
  const preparedSystemId = client.loyalty.systems.generateId(profileId);
  const fileId = client.loyalty.systems.storage.generateFileId(preparedSystemId);
  const bytes = await readSharedAssetBytes(FILE_NAME);
  let systemId: string | undefined;
  let cardId: string | undefined;
  let systemCreateAttempted = false;
  let cardIssueUnknown = false;
  let primaryFailed = false;
  let primaryError: unknown;
  try {
    // 2. Подтверждаем создание своей программы, прежде чем загружать файлы или выпускать карту.
    systemCreateAttempted = true;
    const created = await client.loyalty.systems.create(
      {
        ...draft,
        id: preparedSystemId,
      },
      { profileId },
    );
    if (created.id !== preparedSystemId) {
      throw new ImageScenarioError("create не подтвердил ожидаемый ID программы.");
    }
    systemId = created.id;
    console.log("Временная программа создана:", systemId);

    // 3. Изображение шаблона задаём ДО выпуска карты: существующую подписку root update не меняем.
    await client.loyalty.systems.storage.uploadImage(
      systemId,
      { body: bytes, fileName: FILE_NAME, contentType: "image/jpeg" },
      { fileId: fileId },
    );
    await client.loyalty.systems.patch(systemId, {
      initialSubscription: {
        ...draft.initialSubscription,
        image: { id: fileId },
      },
    });

    // 4. После отправки выпуска неизвестный исход запрещает каскадное удаление программы.
    cardIssueUnknown = true;
    const issued = await client.loyalty.systems.createLoyaltyCard(systemId, {
      profileId,
      basisItemId: null,
      contactInformation: {
        fields: [
          {
            participationFieldType: InformationFieldType.FullName,
            value: "SDK Metadata Holder",
            name: "FullName",
          },
        ],
      },
    });
    if (!issued.id) {
      throw new ImageScenarioError("createLoyaltyCard не вернул ID.");
    }
    cardId = issued.id;
    cardIssueUnknown = false;
    console.log("Временная карта создана:", cardId);

    // 5. Отдельный Full GET нужен примеру для выбора subscriptionId, а не внутренней работе getter.
    const read = await client.loyalty.cards.get(cardId, {
      includeChildItemStats: false,
      includeBalance: false,
    });
    if (read.id !== cardId || read.loyaltySystemId !== systemId) {
      throw new ImageScenarioError("Прочитана другая карта или программа.");
    }
    const matching = read.subscriptions?.filter((entry) => entry.name === draft.initialSubscription?.name) ?? [];
    if (matching.length !== 1) {
      throw new ImageScenarioError("Ожидалась единственная подписка нашего начального шаблона.");
    }
    const subscriptionId = matching[0]?.subscriptionId;
    const issuedImageId = matching[0]?.image?.id;
    if (!subscriptionId || !issuedImageId) {
      throw new ImageScenarioError("Подписка должна иметь subscriptionId и image.id.");
    }

    // Заведомо отсутствующий ID генерируется внутри примера и проверяется по свежей коллекции.
    const missingSubscriptionId = client.loyalty.systems.storage.generateFileId(preparedSystemId);
    if (read.subscriptions?.some((entry) => entry.subscriptionId === missingSubscriptionId)) {
      throw new ImageScenarioError("Демонстрационный отсутствующий ID неожиданно занят.");
    }
    const absent = await client.loyalty.cards.storage.getSubscriptionImageInfo(cardId, missingSubscriptionId);
    if (absent !== null) {
      throw new ImageScenarioError("Для отсутствующей подписки ожидался null.");
    }
    console.log("Отсутствующая подписка: null за один GET — OK.");

    // subscriptionId выбирает подписку, а не файл. Backend может скопировать template: их file ID не сравниваем.
    const info = await client.loyalty.cards.storage.getSubscriptionImageInfo(cardId, subscriptionId);
    if (info?.id !== issuedImageId || !info.url) {
      throw new ImageScenarioError("Ожидалось изображение выбранной подписки с download URL.");
    }

    // Metadata из одного Full GET; url/refreshUrl getter не вызывает. Байты скачивает сам пример.
    console.log("Изображение из Full-карты:", {
      fileId: info.id,
      urlExpiration: info.urlExpiration ?? null,
    });
    if (info.urlExpiration && !(info.urlExpiration.getTime() > Date.now())) {
      throw new ImageScenarioError("URL просрочен или имеет некорректный срок; автоматического refresh/retry нет.");
    }
    const downloaded = await downloadBytes(info.url);
    assertBytesEqual(bytes, downloaded, "loyalty-cards-storage-subscription-image-info");
    console.log("ID и скачанные байты совпали: OK.");
  } catch (error: unknown) {
    primaryFailed = true;
    primaryError = error;
  }

  // 6. Cleanup только подтверждённых элементов; сначала карта, затем программа.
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
    console.error(`Программа сохранена: проверьте карты systemId=${systemId} перед удалением или повтором.`);
  } else if (systemCreateAttempted) {
    console.error(`Исход create неизвестен; проверьте systemId=${preparedSystemId}. Автоматического delete/retry нет.`);
  }
  if (primaryFailed) {
    throw primaryError;
  }
  console.log("loyalty-cards-storage-subscription-image-info: проверки и cleanup — OK.");
}

void main().catch((cause: unknown) => {
  console.error("loyalty-cards-storage-subscription-image-info — FAILED");
  console.error(
    cause instanceof TorrowSdkError
      ? cause.toJSON()
      : cause instanceof ImageScenarioError
        ? cause.message
        : "Сценарий остановлен; проверьте последний этап.",
  );
  process.exitCode = 1;
});
