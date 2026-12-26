/**
 * Низкоуровнево (`storage`): Временная карта: отсутствие аватара, наследование изображения программы и проверка байтов.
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
    userAgent: "torrow-sdk-example/loyalty-cards-storage-image-info",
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

    // 5. До загрузки у программы и карты нет аватара: один Full GET возвращает штатный null.
    const absent = await client.loyalty.cards.storage.getImageInfo(cardId);
    if (absent !== null) {
      throw new ImageScenarioError("До загрузки аватара программы ожидался null.");
    }
    console.log("Аватар отсутствует: null за один GET — OK.");

    // Меняем только аватар программы. Root update карты исключён из-за backend-блокера изображений подписок.
    await client.loyalty.systems.storage.uploadImage(
      systemId,
      { body: bytes, fileName: FILE_NAME, contentType: "image/jpeg" },
      { fileId: fileId },
    );
    await client.loyalty.systems.patch(systemId, { image: { id: fileId } });

    // Сервер выбирает отображаемый card.image с наследованием; собственного image файла карты нет.
    const info = await client.loyalty.cards.storage.getImageInfo(cardId);
    if (info?.id !== fileId || !info.url) {
      throw new ImageScenarioError("Ожидался унаследованный аватар программы с download URL.");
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
    assertBytesEqual(bytes, downloaded, "loyalty-cards-storage-image-info");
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
  console.log("loyalty-cards-storage-image-info: проверки и cleanup — OK.");
}

void main().catch((cause: unknown) => {
  console.error("loyalty-cards-storage-image-info — FAILED");
  console.error(
    cause instanceof TorrowSdkError
      ? cause.toJSON()
      : cause instanceof ImageScenarioError
        ? cause.message
        : "Сценарий остановлен; проверьте последний этап.",
  );
  process.exitCode = 1;
});
