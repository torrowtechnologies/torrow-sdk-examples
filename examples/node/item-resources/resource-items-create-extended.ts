/**
 * Создание ресурса со всеми persistable полями **`ResourceItemForCreateOrUpdate`** (round-trip через `get`):
 * **`name`**, **`description`**, **`usageType`**, **`duration`**, **`code`**, **`buttonName`**, **`schedule`**, **`priceInfo`**,
 * **`id`**, **`image`**.
 *
 * Без `TorrowItemKeysExcludedFromItemWriteBody`: `meta`, `personalInfo`, `groupInfo`, `publicityType`,
 * `searchMode`, `anyoneAccess`, `tags`, `solutionData`, `uniqueName`, `blockInfo`, `masterInfo`,
 * `integrationIds`, `childItemStats`, `feedbackOptions`.
 *
 * Не в теле create (известные исключения):
 * - **`amountProperties`** — сокращённое `{ totalAmount }` невалидно для DB; используйте полный набор defaults как в
 *   `item-services/service-create-with-resources.ts`; **`usageCondition`** — DB schema validation 500;
 * - **`behaviorSettings`** — не входит в тело `POST`: `resources.create` пишет настройки второй записью тегов
 *   (`PUT …/tags`); чтение и изменение — **`resource-items-behavior-settings.ts`**;
 * - **`rating`** — серверный агрегат;
 * - **`priceInfo`**, **`item`**, **`parentResource`** — read-only expand / вычисляемое;
 * - **`itemId`**, **`parentResourceId`**, **`timetableId`** — связанные сущности / server-generated;
 * - **`schedule.calendarId`** — нужен календарь; диапазон без rid получает его в SDK перед запросом;
 *   **`schedule.scheduleRangeExceptions`** — 500 на create (прецедент calendars);
 * - **`loyaltyTransactionPropertiesList`** — нужен `loyaltySystemId` (см. **`loyalty-systems-create-extended.ts`**);
 * - **`ticketProperties`** — runtime booking state;
 * - **`paymentProperties`** — сервер отклонял конфигурацию при create; изменение показано отдельно в `item-resources/resource-items-patch.ts`;
 * - **`serviceDescriptions`** — 500 на create без `resourceGroupId` (ArgumentNullException, прогон …);
 * - **`appendixList`** — DB schema validation 500 на create (прогон …);
 * - **`solutionData`** — **`resource-items-update-solutiondata.ts`**.
 *
 * Под-поля **`PriceProperties`**: subset как **`cases-create-extended.ts`** (без `expences`, `takePrice`, `taxAmount`,
 * `paymentProviderPropertiesList`).
 *
 * Аватар — через **`prepareAndUploadFiles`**: создать с **`Bot.jpg`** → заменить на **`Bot-yellow.jpg`** → снять
 * (`patch`). После каждого шага байты (или отсутствие) аватара сверяются через **`storage.getImageInfo`**.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 * **`profileId`** — query к `create` из `profiles.list`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { generateRid, type ResourceItemForCreateOrUpdate, UsageType } from "@torrow/sdk-client";
import {
  assertExampleSavedMatchesServer,
  exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid,
} from "../_shared/assert-example-data.js";
import { assertFileInfoBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { assertGeneratedRid, assertPreservedRid, assertRidWasNotAdded } from "../_shared/assert-rid.js";

const IMAGE_NAME = "Bot.jpg";
const REPLACEMENT_IMAGE_NAME = "Bot-yellow.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";
const explicitScheduleRid = generateRid();
const explicitPriceScheduleRid = generateRid();

function buildResourceSchedule(): NonNullable<ResourceItemForCreateOrUpdate["schedule"]> {
  const beginning = new Date();
  beginning.setUTCDate(beginning.getUTCDate() + 1);
  beginning.setUTCHours(9, 0, 0, 0);
  const ending = new Date(beginning.getTime());
  ending.setUTCHours(18, 0, 0, 0);

  const secondBeginning = new Date(beginning.getTime());
  secondBeginning.setUTCDate(secondBeginning.getUTCDate() + 1);
  const secondEnding = new Date(ending.getTime());
  secondEnding.setUTCDate(secondEnding.getUTCDate() + 1);

  return {
    scheduleRanges: [
      { name: "SDK automatic RID window", beginning, ending },
      { rid: explicitScheduleRid, name: "SDK explicit RID window", beginning: secondBeginning, ending: secondEnding },
    ],
  };
}

/** Writable-поля ResourceItem (без id/image — добавляются после upload). */
function buildResourceExtended(): ResourceItemForCreateOrUpdate {
  return {
    name: "SDK resource-items-create-extended",
    description: "Полное тело ResourceItemForCreateOrUpdate (SDK example).",
    usageType: UsageType.Specification,
    duration: 3600,
    code: "SDK-RES-001",

    // Надпись кнопки записи на странице ресурса; не больше 50 символов — длину проверяет сервер.
    buttonName: "Забронировать стол",
    schedule: buildResourceSchedule(),
    priceInfo: {
      settings: [
        {
          priceProperties: {
            currencyCode: "RUB",
            priceWithoutDiscount: 700,
            discount: 200,
            salePrice: 500,
            prepayment: 100,
            taxRate: 20,
          },
          schedule: {
            scheduleRanges: [
              {
                name: "SDK automatic price window",
                beginning: new Date("2030-02-01T09:00:00.000Z"),
                ending: new Date("2030-02-01T10:00:00.000Z"),
              },
              {
                rid: explicitPriceScheduleRid,
                name: "SDK explicit price window",
                beginning: new Date("2030-02-02T09:00:00.000Z"),
                ending: new Date("2030-02-02T10:00:00.000Z"),
              },
            ],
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
    userAgent: "torrow-sdk-example/resource-items-create-extended",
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

  // 3. Id ресурса — до create: аватар загружается в puturl именно этого ресурса, прикрепить его можно только к нему.
  const resourceId = client.resources.generateId(profileId);
  let resourceCreated = false;

  try {
    // 4. prepareAndUploadFiles загружает новый файл в puturl ресурса и возвращает фрагмент { image: { id } };
    // элемент он не сохраняет. Если create не удастся, файл останется непривязанным (SDK его не удаляет).
    const createFiles = await client.resources.prepareAndUploadFiles(resourceId, {
      body: imageBytes,
      fileName: IMAGE_NAME,
      contentType: IMAGE_CONTENT_TYPE,
    });
    if (!createFiles.image) {
      throw new Error("prepareAndUploadFiles(create): новый файл должен стать image");
    }
    console.log("prepareAndUploadFiles(create):", JSON.stringify(createFiles));

    // 5. Create: расширенные поля + id + фрагмент аватара.
    const draft: ResourceItemForCreateOrUpdate = {
      ...buildResourceExtended(),
      id: resourceId,
      ...createFiles,
    };
    const created = await client.resources.create(draft, { profileId });
    resourceCreated = true;
    console.log("create:", JSON.stringify(summarizeExampleResult(created)));

    // 6. Прочитать и сверить отправленное тело с get.
    const read = await client.resources.get(resourceId);
    console.log("get:", JSON.stringify(summarizeExampleResult(read)));
    assertExampleSavedMatchesServer(
      draft,
      read,
      [exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid({ subtreeContext: "resource-items-create-extended" })],
      "resource-items-create-extended",
    );
    assertGeneratedRid(read.schedule?.scheduleRanges?.[0]?.rid, "resource.schedule.scheduleRanges[0]");
    assertPreservedRid(
      read.schedule?.scheduleRanges?.[1]?.rid,
      explicitScheduleRid,
      "resource.schedule.scheduleRanges[1]",
    );
    assertGeneratedRid(
      read.priceInfo?.settings?.[0]?.schedule?.scheduleRanges?.[0]?.rid,
      "resource.priceInfo.settings[0].schedule.scheduleRanges[0]",
    );
    assertPreservedRid(
      read.priceInfo?.settings?.[0]?.schedule?.scheduleRanges?.[1]?.rid,
      explicitPriceScheduleRid,
      "resource.priceInfo.settings[0].schedule.scheduleRanges[1]",
    );
    assertRidWasNotAdded(draft.schedule?.scheduleRanges?.[0]?.rid, "resource draft.schedule.scheduleRanges[0]");
    assertRidWasNotAdded(
      draft.priceInfo?.settings?.[0]?.schedule?.scheduleRanges?.[0]?.rid,
      "resource draft.priceInfo.settings[0].schedule.scheduleRanges[0]",
    );
    console.log("RID расписаний ресурса и цен: automatic + explicit — OK");

    console.log("Поля после create совпадают с ответом get (рекурсивно по поддереву draft).");

    // 7. Скачать аватар после create и сравнить байты с загруженным файлом.
    await assertFileInfoBytes(
      await client.resources.storage.getImageInfo(resourceId),
      imageBytes,
      "resource-items-create-extended/image-after-create",
    );

    // 8. Заменить аватар: current нужен, чтобы prepareAndUploadFiles знал текущий image. Новый файл → новый { id },
    // patch (GET + полный PUT с CAS по версии) записывает только image.
    const beforeReplace = await client.resources.get(resourceId);
    const replaceFiles = await client.resources.prepareAndUploadFiles(
      resourceId,
      { body: replacementBytes, fileName: REPLACEMENT_IMAGE_NAME, contentType: IMAGE_CONTENT_TYPE },
      { current: beforeReplace },
    );
    if (!replaceFiles.image || replaceFiles.image.id === beforeReplace.image?.id) {
      throw new Error("prepareAndUploadFiles(replace): ожидаем новый image");
    }
    const replaced = await client.resources.patch(resourceId, replaceFiles);
    console.log("patch(replace):", JSON.stringify({ changed: replaced.changed }));
    await assertFileInfoBytes(
      await client.resources.storage.getImageInfo(resourceId),
      replacementBytes,
      "resource-items-create-extended/image-after-replace",
    );

    // 9. Снять аватар: пустой набор при существующем current.image даёт image: null.
    const beforeRemove = await client.resources.get(resourceId);
    const removeFiles = await client.resources.prepareAndUploadFiles(resourceId, null, { current: beforeRemove });
    if (removeFiles.image !== null) {
      throw new Error("prepareAndUploadFiles(remove): ожидаем image: null");
    }
    await client.resources.patch(resourceId, removeFiles);
    if ((await client.resources.storage.getImageInfo(resourceId)) !== null) {
      throw new Error("resource-items-create-extended: аватар не снят");
    }
    console.log("image after remove: null — OK");
  } finally {
    // 10. Удаляем только подтверждённо созданный ресурс (без рекурсии и прикреплённых вложенных элементов);
    // ошибка очистки не скрывает первичную ошибку сценария.
    if (resourceCreated) {
      try {
        const deletedCount = await client.resources.delete(resourceId);
        console.log(`cleanup delete: removed ${deletedCount} item(s)`);
      } catch (error) {
        console.error(`cleanup resource ${resourceId}:`, error);
      }
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
