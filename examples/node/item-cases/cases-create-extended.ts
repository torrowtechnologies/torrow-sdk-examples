/**
 * Создание события с полями формы приложения Torrow (тип Time):
 * name/description/place/image, beginDate/endDate, caseType, caseState (TimeControlled для Time),
 * needApproval, createSingleCases/hidden, registration*, maxConsumerQuantity, checkinPermission,
 * participateFieldRequirements, priceInfo; плюс bookingDuration/priority как расширенные.
 * Аватар — через **`prepareAndUploadFiles`**: создать с **`Bot.jpg`** → заменить на **`Bot-yellow.jpg`** → снять (`patch`);
 * после каждого шага байты (или отсутствие) аватара сверяются через **`storage.getImageInfo`**. Затем cleanup `delete`.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**). **`profileId`** — query к `create` из `profiles.list`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { type CaseItemForCreate, CaseState, CaseType, PublicityType, UserAccessLevel } from "@torrow/sdk-client";
import {
  assertExampleSavedMatchesServer,
  exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid,
} from "../_shared/assert-example-data.js";
import { assertFileInfoBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const IMAGE_NAME = "Bot.jpg";
const REPLACEMENT_IMAGE_NAME = "Bot-yellow.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";
const CREATE_PUBLICITY = PublicityType.PublicAvailable;

function caseWindow(): { beginDate: Date; endDate: Date } {
  const beginDate = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const endDate = new Date(beginDate.getTime() + 60 * 60 * 1000);

  return { beginDate, endDate };
}

/** Writable-поля CaseItem (без id/image — добавляются после upload). */
function buildCaseExtended(): CaseItemForCreate {
  const { beginDate, endDate } = caseWindow();
  const title = "SDK cases-create-extended";

  return {
    name: title,
    description: "Расширенное тело создания Case (SDK example).",
    beginDate,
    endDate,
    place: "Москва, SDK example",
    caseType: CaseType.Time,

    // Для caseType Time API сохраняет TimeControlled (как у события из услуги).
    caseState: CaseState.TimeControlled,
    registrationOpen: 86400,
    registrationClose: 3600,
    bookingDuration: 3600,
    maxConsumerQuantity: 10,
    needApproval: false,
    createSingleCases: false,
    hidden: false,
    priority: 1,
    checkinPermission: {
      userAccessLevel: UserAccessLevel.Authenticated,
      consumerMinTimeSecBetweenCasesInService: 0,
    },
    participateFieldRequirements: {
      commentFieldName: "Комментарий",
    },
    priceInfo: {
      settings: [
        {
          priceProperties: {
            currencyCode: "RUB",
            salePrice: 1000,
            priceWithoutDiscount: 1200,
            discount: 200,
          },
        },
      ],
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
    userAgent: "torrow-sdk-example/cases-create-extended",
  });

  // 1. Локальные файлы аватара: исходный и замена.
  const imageBytes = await readSharedAssetBytes(IMAGE_NAME);
  const replacementBytes = await readSharedAssetBytes(REPLACEMENT_IMAGE_NAME);

  // 2. Профиль — query `profileId` у create.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // 3. Id события — до create: аватар загружается в puturl именно этого события, прикрепить его можно только к нему.
  const caseId = client.cases.generateId(profileId);

  // 4. prepareAndUploadFiles загружает новый файл в puturl события и возвращает фрагмент { image: { id } };
  // элемент он не сохраняет. Если create не удастся, файл останется непривязанным (SDK его не удаляет).
  const createFiles = await client.cases.prepareAndUploadFiles(caseId, {
    body: imageBytes,
    fileName: IMAGE_NAME,
    contentType: IMAGE_CONTENT_TYPE,
  });
  if (!createFiles.image) {
    throw new Error("prepareAndUploadFiles(create): новый файл должен стать image");
  }
  console.log("prepareAndUploadFiles(create):", JSON.stringify(createFiles));

  const draft: CaseItemForCreate = {
    ...buildCaseExtended(),
    id: caseId,
    ...createFiles,
  };
  let createConfirmed = false;
  let primaryFailed = false;
  let primaryError: unknown;

  try {
    // 5. Create: расширенные поля + id + фрагмент аватара. Только успешный ответ разрешает cleanup item.
    const created = await client.cases.create(draft, {
      profileId,
      publicityType: CREATE_PUBLICITY,
    });
    createConfirmed = true;
    console.log("create:", JSON.stringify(summarizeExampleResult(created)));

    // 6. Прочитать и сверить отправленное тело с get.
    const read = await client.cases.get(caseId);
    console.log("get:", JSON.stringify(summarizeExampleResult(read)));
    if (read.publicityType !== CREATE_PUBLICITY) {
      throw new Error(`cases-create-extended: ожидалась publicity ${CREATE_PUBLICITY}, получено ${read.publicityType}`);
    }
    assertExampleSavedMatchesServer(
      draft,
      read,
      [exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid({ subtreeContext: "cases-create-extended" })],
      "cases-create-extended",
    );

    console.log("Поля после create совпадают с ответом get (рекурсивно по поддереву draft).");

    // 7. Скачать аватар после create и сравнить байты с загруженным файлом.
    await assertFileInfoBytes(
      await client.cases.storage.getImageInfo(caseId),
      imageBytes,
      "cases-create-extended/image-after-create",
    );

    // 8. Заменить аватар: current нужен, чтобы prepareAndUploadFiles знал текущий image. Новый файл → новый { id },
    // patch (GET + полный PUT с CAS по версии) записывает только image.
    const beforeReplace = await client.cases.get(caseId);
    const replaceFiles = await client.cases.prepareAndUploadFiles(
      caseId,
      { body: replacementBytes, fileName: REPLACEMENT_IMAGE_NAME, contentType: IMAGE_CONTENT_TYPE },
      { current: beforeReplace },
    );
    if (!replaceFiles.image || replaceFiles.image.id === beforeReplace.image?.id) {
      throw new Error("prepareAndUploadFiles(replace): ожидаем новый image");
    }
    const replaced = await client.cases.patch(caseId, replaceFiles);
    console.log("patch(replace):", JSON.stringify({ changed: replaced.changed }));
    await assertFileInfoBytes(
      await client.cases.storage.getImageInfo(caseId),
      replacementBytes,
      "cases-create-extended/image-after-replace",
    );

    // 9. Снять аватар: пустой набор при существующем current.image даёт image: null.
    const beforeRemove = await client.cases.get(caseId);
    const removeFiles = await client.cases.prepareAndUploadFiles(caseId, null, { current: beforeRemove });
    if (removeFiles.image !== null) {
      throw new Error("prepareAndUploadFiles(remove): ожидаем image: null");
    }
    await client.cases.patch(caseId, removeFiles);
    if ((await client.cases.storage.getImageInfo(caseId)) !== null) {
      throw new Error("cases-create-extended: аватар не снят");
    }
    console.log("image after remove: null — OK");
  } catch (error: unknown) {
    primaryFailed = true;
    primaryError = error;
  }

  // 10. Не удаляем событие при неопределённом create; cleanup-error не скрывает первичную ошибку.
  if (createConfirmed) {
    try {
      const deletedCount = await client.cases.delete(caseId);
      console.log(`cleanup delete: removed ${deletedCount} item(s)`);
    } catch (cleanupError: unknown) {
      console.error(`cleanup события не подтверждён; проверьте caseId=${caseId}. Повтора нет.`);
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
