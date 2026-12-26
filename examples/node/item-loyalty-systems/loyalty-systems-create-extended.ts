/**
 * Создание программы лояльности со всеми writable-полями **`LoyaltySystemItemForCreateOrUpdate`**
 * (без `TorrowItemKeysExcludedFromItemWriteBody`: `meta`, `personalInfo`, `groupInfo`, `publicityType`,
 * `searchMode`, `anyoneAccess`, `tags`, `solutionData`, `uniqueName`, `blockInfo`, `masterInfo`,
 * `integrationIds`, `childItemStats`, `feedbackOptions`; **`rating`** — серверный агрегат, не шлём;
 * **`referralProgramIds`** — id с ObjectType `ReferralProgram` (в публичном API/SDK нет create — не шлём);
 * **`commentFieldName`** в requirements на get → `null` (не шлём).
 * Как в форме приложения Torrow: issue/access/update-key defaults + dates/usagePeriod/
 * beginTransactionValues/accountingProductNames/initialSubscription/businessCardId/
 * contactInformationFieldsRequirements; плюс `numeratorInfo`, subscription `image`.
 * С **`Bot.jpg`** для аватара и **`Bot-yellow.jpg`** для стартовой подписки. Затем `get` + сверка и байты.
 * Аватар — через **`prepareAndUploadFiles`**: создать → заменить на **`Bot-yellow.jpg`** → снять (`patch`); после каждого
 * шага байты (или отсутствие) аватара сверяются через **`storage.getImageInfo`**. Выпущенная карта программы
 * показывает новую картинку программы (своего аватара у карты нет), а после снятия — отсутствие аватара.
 * Картинка начальной подписки — не аватар элемента: она загружается через **`storage.uploadImage`**.
 * @exampleMutates true
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 * **`profileId`** / **`businessCardId`** — `profiles.list()[0].id` (профиль = контакт-визитка).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  TorrowSdkError,
  AnyoneAccess,
  LoyaltyCardIssueType,
  LoyaltyCardUpdateKeyInformation,
  LoyaltyCardUpdateNonKeyInformation,
  InformationFieldRequirementType,
  InformationFieldType,
  type CreateLoyaltyCardReq,
  type LoyaltySystemItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import {
  assertExampleSavedMatchesServer,
  exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid,
} from "../_shared/assert-example-data.js";
import { assertBytesEqual, assertFileInfoBytes, downloadBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

/** Ошибка проверки примера: сообщение задано локально и не содержит ответа сервера или presigned URL. */
class ImageScenarioError extends Error {}

const IMAGE_NAME = "Bot.jpg";
const SUBSCRIPTION_IMAGE_NAME = "Bot-yellow.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";

/** Держатель карты: обязательные поля `contactInformationFieldsRequirements` программы (ФИО и email). */
const CARD_HOLDER: CreateLoyaltyCardReq["contactInformation"] = {
  fields: [
    { participationFieldType: InformationFieldType.FullName, value: "SDK Card Holder", name: "ФИО" },
    { participationFieldType: InformationFieldType.MainEmail, value: "sdk-holder@example.com", name: "Email" },
  ],
};

/** Связи, полученные перед сборкой полного тела программы. */
type ExtendedRefs = {
  /** Профиль-визитка владельца программы. */
  businessCardId: string;
  /** Загруженный файл только начальной подписки, отдельный от аватара. */
  subscriptionImageId: string;
};

/** Writable-поля LoyaltySystemItem (без id/image — добавляются после upload). */
function buildLoyaltySystemExtended(refs: ExtendedRefs): LoyaltySystemItemForCreateOrUpdate {
  const startDate = new Date();
  const expiredDate = new Date(startDate);
  expiredDate.setFullYear(expiredDate.getFullYear() + 1);

  return {
    name: "SDK loyalty-systems-create-extended",
    description: "Полное тело LoyaltySystemItemForCreateOrUpdate (SDK example).",
    businessCardId: refs.businessCardId,

    // Дефолты формы создания приложения Torrow.
    loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
    loyaltyCardAnyoneAccess: AnyoneAccess.Read,
    loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyDisallowed,
    loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyDisallowed,
    loyaltyCardUsagePeriod: 365,
    startDate,
    expiredDate,
    numeratorInfo: {
      firstSequenceNumber: 1,
      lastSequenceNumber: 9999,
      stepSequenceNumber: 1,
      resetDateCron: "0 0 1 1 *",
      fullNumberExpression: "{n}",
    },
    beginTransactionValues: [{ product: 1, amount: 100 }],
    initialSubscription: {
      name: "Базовая",
      usagePeriod: 30,
      transactionValues: [{ product: 1, amount: 50 }],
      image: { id: refs.subscriptionImageId },
    },
    accountingProductNames: [
      {
        productId: 1,
        name: {
          languageMessageList: [{ default: true, languageList: ["ru"], text: "SDK product 1" }],
        },
        minimumValue: 0,
        notificationValue: 10,
      },
    ],
    contactInformationFieldsRequirements: {
      participateFieldRequirementList: [
        {
          participationFieldType: InformationFieldType.FullName,
          participationFieldRequirementType: InformationFieldRequirementType.Required,
          name: "ФИО",
        },
        {
          participationFieldType: InformationFieldType.MainEmail,
          participationFieldRequirementType: InformationFieldRequirementType.Required,
          name: "Email",
        },
        {
          participationFieldType: InformationFieldType.MainPhone,
          participationFieldRequirementType: InformationFieldRequirementType.Optional,
          name: "Телефон",
        },
        {
          participationFieldType: InformationFieldType.Address,
          participationFieldRequirementType: InformationFieldRequirementType.Optional,
          name: "Адрес",
        },
      ],

      // commentFieldName на get приходит null — не шлём.
    },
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
    userAgent: "torrow-sdk-example/loyalty-systems-create-extended",
  });

  // 1. Разные файлы позволяют обнаружить подмену подписки аватаром.
  const imageBytes = await readSharedAssetBytes(IMAGE_NAME);
  const subscriptionImageBytes = await readSharedAssetBytes(SUBSCRIPTION_IMAGE_NAME);
  if (
    imageBytes.length === subscriptionImageBytes.length &&
    imageBytes.every((byte, i) => byte === subscriptionImageBytes[i])
  ) {
    throw new ImageScenarioError("Assets аватара и подписки должны различаться байтами.");
  }

  // 2. Профиль — query `profileId` у create и `businessCardId` (визитка = контакт профиля).
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new ImageScenarioError(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let systemId: string | undefined;
  let cardId: string | undefined;
  let cardIssueUnknown = false;
  let createAttempted = false;
  let createConfirmed = false;
  let primaryFailed = false;
  let primaryError: unknown;
  try {
    // 3. Id программы — до create: файлы загружаются в puturl именно этой программы.
    systemId = client.loyalty.systems.generateId(profileId);

    // 4. Аватар — через prepareAndUploadFiles: файл загружается и возвращается фрагмент { image: { id } }.
    // Картинка начальной подписки — не аватар элемента, поэтому загружается низкоуровневым storage.uploadImage.
    const createFiles = await client.loyalty.systems.prepareAndUploadFiles(systemId, {
      body: imageBytes,
      fileName: IMAGE_NAME,
      contentType: IMAGE_CONTENT_TYPE,
    });
    const imageId = createFiles.image?.id;
    if (!imageId) {
      throw new ImageScenarioError("prepareAndUploadFiles(create): новый файл должен стать image.");
    }
    const subscriptionImage = await client.loyalty.systems.storage.uploadImage(systemId, {
      body: subscriptionImageBytes,
      fileName: SUBSCRIPTION_IMAGE_NAME,
      contentType: IMAGE_CONTENT_TYPE,
    });
    if (imageId === subscriptionImage.id) {
      throw new ImageScenarioError("Файлам аватара и подписки нужны разные ID.");
    }
    console.log("prepareAndUploadFiles(create):", JSON.stringify(createFiles));

    // 5. Create: все writable-поля + id + фрагмент аватара.
    const draft: LoyaltySystemItemForCreateOrUpdate = {
      ...buildLoyaltySystemExtended({
        businessCardId: profileId,
        subscriptionImageId: subscriptionImage.id,
      }),
      id: systemId,
      ...createFiles,
    };
    createAttempted = true;
    const created = await client.loyalty.systems.create(draft, { profileId });
    if (created.id !== systemId) {
      throw new ImageScenarioError("create: ID подтверждённой программы не совпадает с отправленным.");
    }
    createConfirmed = true;
    console.log("create:", JSON.stringify(summarizeExampleResult(created)));

    // 6. Прочитать и сверить отправленное тело с get.
    const read = await client.loyalty.systems.get(systemId);
    console.log("get:", JSON.stringify(summarizeExampleResult(read)));
    assertExampleSavedMatchesServer(
      draft,
      read,
      [exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid({ subtreeContext: "loyalty-systems-create-extended" })],
      "loyalty-systems-create-extended",
    );
    console.log("Поля после create совпадают с ответом get (рекурсивно по поддереву draft).");

    // 7. Основной аватар читается своим getter (Full + metadata), затем явно скачивается.
    const imageInfo = await client.loyalty.systems.storage.getImageInfo(systemId);
    if (imageInfo?.id !== imageId) {
      throw new ImageScenarioError("storage.getImageInfo: ожидаем загруженный аватар.");
    }
    await assertFileInfoBytes(imageInfo, imageBytes, "loyalty-systems-create-extended/image-after-create");

    // 8. Подписка читается из Full-программы одним GET; refreshUrl аватара ей не подходит.
    const subscriptionInfo = await client.loyalty.systems.storage.getInitialSubscriptionImageInfo(systemId);
    if (subscriptionInfo?.id !== subscriptionImage.id || !subscriptionInfo.url) {
      throw new ImageScenarioError("storage.getInitialSubscriptionImageInfo: ожидаем файл подписки с download URL.");
    }
    const subscriptionDownloaded = await downloadBytes(subscriptionInfo.url);
    assertBytesEqual(
      subscriptionImageBytes,
      subscriptionDownloaded,
      "loyalty-systems-create-extended/subscription-image",
    );
    console.log(`initial subscription download: ${subscriptionDownloaded.length} B from Full-program image.url — OK`);

    // 9. Выпустить карту: её аватар — картинка программы, поэтому дальше по карте видно замену и снятие.
    // После начала выпуска ошибка не доказывает отсутствие карты: каскадное удаление программы тогда запрещено.
    cardIssueUnknown = true;
    const card = await client.loyalty.systems.createLoyaltyCard(systemId, {
      profileId,
      basisItemId: null,
      contactInformation: CARD_HOLDER,
    });
    if (!card.id) {
      throw new ImageScenarioError("createLoyaltyCard: в ответе нет id карты.");
    }
    cardId = card.id;
    cardIssueUnknown = false;
    console.log("createLoyaltyCard:", JSON.stringify(summarizeExampleResult(card)));

    // 10. Заменить аватар программы: current нужен, чтобы prepareAndUploadFiles знал текущий image; patch (GET + полный
    // PUT с CAS по версии) меняет только image, подписка остаётся прежней.
    const beforeReplace = await client.loyalty.systems.get(systemId);
    const replaceFiles = await client.loyalty.systems.prepareAndUploadFiles(
      systemId,
      { body: subscriptionImageBytes, fileName: SUBSCRIPTION_IMAGE_NAME, contentType: IMAGE_CONTENT_TYPE },
      { current: beforeReplace },
    );
    if (!replaceFiles.image || replaceFiles.image.id === imageId) {
      throw new ImageScenarioError("prepareAndUploadFiles(replace): ожидаем новый image.");
    }
    const replaced = await client.loyalty.systems.patch(systemId, replaceFiles);
    console.log("patch(replace):", JSON.stringify({ changed: replaced.changed }));
    await assertFileInfoBytes(
      await client.loyalty.systems.storage.getImageInfo(systemId),
      subscriptionImageBytes,
      "loyalty-systems-create-extended/image-after-replace",
    );

    // 11. Карта показывает новую картинку программы (Full-карта подставляет картинку системы).
    const cardAvatar = await client.loyalty.cards.storage.getImageInfo(cardId);
    if (cardAvatar?.id !== replaceFiles.image.id) {
      throw new ImageScenarioError("Карта должна показывать новую картинку программы.");
    }
    await assertFileInfoBytes(cardAvatar, subscriptionImageBytes, "loyalty-systems-create-extended/card-avatar");

    // 12. Снять аватар: пустой набор при существующем current.image даёт image: null.
    const beforeRemove = await client.loyalty.systems.get(systemId);
    const removeFiles = await client.loyalty.systems.prepareAndUploadFiles(systemId, null, { current: beforeRemove });
    if (removeFiles.image !== null) {
      throw new ImageScenarioError("prepareAndUploadFiles(remove): ожидаем image: null.");
    }
    await client.loyalty.systems.patch(systemId, removeFiles);
    if ((await client.loyalty.systems.storage.getImageInfo(systemId)) !== null) {
      throw new ImageScenarioError("Аватар программы не снят.");
    }

    // Своей картинки у карты нет, поэтому без картинки программы аватара у неё тоже нет.
    if ((await client.loyalty.cards.storage.getImageInfo(cardId)) !== null) {
      throw new ImageScenarioError("После снятия картинки программы у карты не должно быть аватара.");
    }
    console.log("image after remove: null (программа и карта) — OK");
  } catch (error: unknown) {
    primaryFailed = true;
    primaryError = error;
  }

  // 13. Cleanup только ACK-сущностей: сначала карта, затем программа. После неизвестной записи нужен отдельный read.
  let cardCleanupConfirmed = !cardIssueUnknown;
  if (cardId) {
    cardCleanupConfirmed = false;
    try {
      const count = await client.loyalty.cards.delete(cardId, { cascade: true, withPinnedItems: false });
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
  if (createConfirmed && systemId && !cardCleanupConfirmed) {
    console.error(`Программа сохранена: проверьте карты systemId=${systemId} перед любым удалением или повтором.`);
  } else if (createConfirmed && systemId) {
    try {
      const deletedCount = await client.loyalty.systems.delete(systemId, {
        cascade: true,
        withPinnedItems: false,
      });
      if (deletedCount < 1) {
        throw new ImageScenarioError("Удаление временной программы не подтверждено.");
      }
      console.log(`cleanup delete system: removed ${deletedCount} item(s)`);
    } catch (cleanupError: unknown) {
      console.error(`cleanup программы не подтверждён; проверьте состояние по systemId=${systemId}. Повтора нет.`);
      if (!primaryFailed) {
        throw cleanupError;
      }
    }
  } else if (createAttempted) {
    console.error(`Исход create неизвестен; проверьте systemId=${systemId}. Автоматического delete/retry нет.`);
  }
  if (primaryFailed) {
    throw primaryError;
  }
  console.log("loyalty-systems-create-extended: проверки и cleanup — OK");
}

main().catch((error: unknown) => {
  console.error("loyalty-systems-create-extended — FAILED");
  console.error(
    error instanceof TorrowSdkError
      ? error.toJSON()
      : error instanceof ImageScenarioError
        ? error.message
        : "Сценарий остановлен; проверьте последний этап.",
  );
  process.exitCode = 1;
});
