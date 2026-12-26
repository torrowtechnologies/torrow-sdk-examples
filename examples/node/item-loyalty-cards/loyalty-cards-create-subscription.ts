/**
 * Создание подписки менеджером программы: задаём `initialSubscription` на системе →
 * `createLoyaltyCard` выпускает карту уже с подпиской.
 *
 * `POST .../loyaltycards/{id}/subscription` (`createSubscription`) требует **Manager** на карте;
 * держатель после выпуска — только **Reader**, поэтому API createSubscription от имени
 * владельца программы на только что выпущенной карте не сработает.
 *
 * Аватар программы (он же аватар карты) готовится через `loyalty.systems.prepareAndUploadFiles`; картинка шаблона подписки —
 * не аватар элемента и загружается через `loyalty.systems.storage.uploadImage`.
 *
 * Чтение подписок владельцем карты — `loyalty-cards-list-subscriptions.ts`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  LoyaltyCardUpdateNonKeyInformation,
  LoyaltyCardUpdateKeyInformation,
  InformationFieldType,
  LoyaltyCardIssueType,
  AnyoneAccess,
  TorrowSdkError,
  type CreateLoyaltyCardReq,
  type LoyaltyCardItem,
  type LoyaltySystemItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { assertBytesEqual, downloadBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

/** Ошибка проверки примера: сообщение задано локально и не содержит ответа сервера или presigned URL. */
class ImageScenarioError extends Error {}

const IMAGE_NAME = "Bot.jpg";
const SUBSCRIPTION_IMAGE_NAME = "Bot-yellow.jpg";
const SUBSCRIPTION_NAME = "SDK initial subscription";
const IMAGE_CONTENT_TYPE = "image/jpeg";

const draft: LoyaltySystemItemForCreateOrUpdate = {
  loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
  loyaltyCardAnyoneAccess: AnyoneAccess.Read,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyDisallowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyDisallowed,
  name: "SDK loyalty-cards-create-subscription (temp)",
  description: "Manager issues card with initialSubscription.",

  // Подписка, которую менеджер программы задаёт при создании системы.
  initialSubscription: {
    name: SUBSCRIPTION_NAME,
    usagePeriod: 30 * 24 * 60 * 60,
    transactionValues: [{ product: 1, amount: 10 }],
  },
  accountingProductNames: [
    {
      productId: 1,
      name: {
        languageMessageList: [{ default: true, languageList: ["ru"], text: "SDK product 1" }],
      },
    },
  ],
};

/** Безопасное краткое представление подписок из карточки; presigned URL сюда не попадают. */
function summarizeSubscriptions(subscriptions: LoyaltyCardItem["subscriptions"]): Record<string, unknown> {
  const list = subscriptions ?? [];

  return {
    count: list.length,
    items: list.map((s) => ({
      subscriptionId: s.subscriptionId ? `${s.subscriptionId.slice(0, 8)}…` : null,
      name: s.name ?? null,
      state: s.state ?? null,
      createDate: s.createDate?.toISOString() ?? null,
      beginDate: s.beginDate?.toISOString() ?? null,
      endDate: s.endDate?.toISOString() ?? null,
      caseParticipantId: s.caseParticipantId ? `${s.caseParticipantId.slice(0, 8)}…` : null,
    })),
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
    userAgent: "torrow-sdk-example/loyalty-cards-create-subscription",
  });

  // 1. Профиль менеджера (= владельца новой программы).
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new ImageScenarioError(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // 2. Разные assets и ID делают подмену подписки аватаром заметной.
  const imageBytes = await readSharedAssetBytes(IMAGE_NAME);
  const subscriptionBytes = await readSharedAssetBytes(SUBSCRIPTION_IMAGE_NAME);
  if (imageBytes.length === subscriptionBytes.length && imageBytes.every((byte, i) => byte === subscriptionBytes[i])) {
    throw new ImageScenarioError("Assets аватара и подписки должны различаться байтами.");
  }

  // Id программы до create: файлы загружаются в puturl именно этой программы.
  const preparedSystemId = client.loyalty.systems.generateId(profileId);

  let systemId: string | undefined;
  let cardId: string | undefined;
  let systemCreateAttempted = false;
  let cardIssueUnknown = false;
  let primaryFailed = false;
  let primaryError: unknown;
  try {
    // 3. Загрузка до create: аватар программы — через prepareAndUploadFiles (фрагмент { image: { id } }),
    // шаблон подписки — не аватар элемента, поэтому storage.uploadImage. Байты и имена различаются.
    const avatarFiles = await client.loyalty.systems.prepareAndUploadFiles(preparedSystemId, {
      body: imageBytes,
      fileName: IMAGE_NAME,
      contentType: IMAGE_CONTENT_TYPE,
    });
    const imageId = avatarFiles.image?.id;
    if (!imageId) {
      throw new ImageScenarioError("prepareAndUploadFiles: новый файл должен стать image программы.");
    }
    console.log(`program avatar upload: ${imageBytes.length} B`);
    const subscriptionImage = await client.loyalty.systems.storage.uploadImage(preparedSystemId, {
      body: subscriptionBytes,
      fileName: SUBSCRIPTION_IMAGE_NAME,
      contentType: IMAGE_CONTENT_TYPE,
    });
    if (imageId === subscriptionImage.id) {
      throw new ImageScenarioError("Файлам аватара и подписки нужны разные ID.");
    }
    console.log(`initial subscription upload: ${subscriptionBytes.length} B`);

    // 4. Создаём свою программу; только успешный ответ с ожидаемым ID разрешает последующий cleanup.
    const systemDraft: LoyaltySystemItemForCreateOrUpdate = {
      ...draft,
      id: preparedSystemId,
      ...avatarFiles,
      initialSubscription: {
        ...draft.initialSubscription,
        image: subscriptionImage,
      },
    };
    systemCreateAttempted = true;
    const created = await client.loyalty.systems.create(systemDraft, { profileId });
    if (created.id !== preparedSystemId) {
      throw new ImageScenarioError("create: ID подтверждённой программы не совпадает с отправленным.");
    }
    systemId = created.id;
    console.log("create system:", JSON.stringify(summarizeExampleResult(created)));

    // 5. Выпуск карты — подписка из initialSubscription попадает на карту.
    const cardDraft: CreateLoyaltyCardReq = {
      profileId,
      basisItemId: null,
      contactInformation: {
        fields: [
          {
            participationFieldType: InformationFieldType.FullName,
            value: "SDK Subscription Holder",
            name: "FullName",
          },
        ],
      },
    };

    // После начала выпуска ошибка не доказывает отсутствие карты: каскадное удаление программы запрещено.
    cardIssueUnknown = true;
    const card = await client.loyalty.systems.createLoyaltyCard(systemId, cardDraft);
    if (!card.id) {
      throw new ImageScenarioError("createLoyaltyCard: в ответе нет id карты");
    }
    cardId = card.id;
    cardIssueUnknown = false;
    console.log(
      "createLoyaltyCard:",
      JSON.stringify({
        ...summarizeExampleResult(card),
        fullNumber: card.cardNumber?.fullNumber ?? null,
        subscriptions: summarizeSubscriptions(card.subscriptions),
      }),
    );

    // 6. Выбираем именно подписку начального шаблона, проверяя однозначность и её собственный ID.
    const read = await client.loyalty.cards.get(cardId, { includeChildItemStats: false });
    console.log("subscriptions:", JSON.stringify(summarizeSubscriptions(read.subscriptions)));
    const matching = read.subscriptions?.filter((entry) => entry.name === SUBSCRIPTION_NAME) ?? [];
    if (matching.length !== 1) {
      throw new ImageScenarioError("Ожидали единственную подписку из initialSubscription на выпущенной карте.");
    }
    const subscription = matching.find((entry) => entry.subscriptionId?.trim());
    const subscriptionId = subscription?.subscriptionId;
    const issuedImageId = subscription?.image?.id;
    if (!subscriptionId || !issuedImageId) {
      throw new ImageScenarioError("Выбранная подписка должна иметь subscriptionId и прикреплённый image.id.");
    }
    console.log(
      "selected subscription:",
      JSON.stringify({
        subscriptionId,
        imageId: issuedImageId,
      }),
    );

    // 7. Карта отображает аватар программы. Getter читает один Full, не card image/info и не refreshUrl.
    const avatar = await client.loyalty.cards.storage.getImageInfo(cardId);
    if (avatar?.id !== imageId || !avatar.url) {
      throw new ImageScenarioError("Ожидали унаследованный аватар программы с download URL.");
    }
    const avatarBytes = await downloadBytes(avatar.url);
    assertBytesEqual(imageBytes, avatarBytes, "loyalty-cards-create-subscription/inherited-avatar");
    console.log(`inherited avatar download: ${avatarBytes.length} B from Full-card image.url — OK`);

    // 8. Getter выбирает подписку по subscriptionId; file ID сверяем со свежей карточкой.
    // При выпуске backend может скопировать файл шаблона: его ID не обязан совпадать с issuedImageId.
    const subscriptionInfo = await client.loyalty.cards.storage.getSubscriptionImageInfo(cardId, subscriptionId);
    if (subscriptionInfo?.id !== issuedImageId || !subscriptionInfo.url) {
      throw new ImageScenarioError("Ожидали изображение именно выбранной подписки с download URL.");
    }
    const subscriptionDownloaded = await downloadBytes(subscriptionInfo.url);
    assertBytesEqual(subscriptionBytes, subscriptionDownloaded, "loyalty-cards-create-subscription/selected-image");
    console.log(
      `selected subscription download: ${subscriptionDownloaded.length} B from Full-card subscription.image.url — OK`,
    );
  } catch (error: unknown) {
    primaryFailed = true;
    primaryError = error;
  }

  // 9. Cleanup только ACK-сущностей: сначала карта, затем программа. Ошибки не скрывают исходный сбой.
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
      console.log(`cleanup delete card: removed ${count} item(s)`);
    } catch (cleanupError: unknown) {
      console.error(`cleanup карты не подтверждён; проверьте cardId=${cardId}, systemId=${systemId}. Повтора нет.`);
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
      console.log(`cleanup delete system: removed ${count} item(s)`);
    } catch (cleanupError: unknown) {
      console.error(`cleanup программы не подтверждён; проверьте systemId=${systemId}. Повтора нет.`);
      if (!primaryFailed) {
        throw cleanupError;
      }
    }
  } else if (systemId) {
    // Неизвестный выпуск или удаление карты требует чтения состояния, а не каскадной записи.
    console.error(`Программа сохранена: проверьте карты systemId=${systemId} перед любым удалением или повтором.`);
  } else if (systemCreateAttempted) {
    console.error(`Исход create неизвестен; проверьте systemId=${preparedSystemId}. Автоматического delete/retry нет.`);
  }
  if (primaryFailed) {
    throw primaryError;
  }
  console.log("loyalty-cards-create-subscription: проверки и cleanup — OK");
}

main().catch((error: unknown) => {
  console.error("loyalty-cards-create-subscription — FAILED");
  console.error(
    error instanceof TorrowSdkError
      ? error.toJSON()
      : error instanceof ImageScenarioError
        ? error.message
        : "Сценарий остановлен; проверьте последний этап.",
  );
  process.exitCode = 1;
});
