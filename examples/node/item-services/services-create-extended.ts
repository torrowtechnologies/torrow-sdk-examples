/**
 * Создание услуги с полями формы приложения Torrow (тип RegisterOnTime) и
 * persistable полями **`ServiceItemForCreateOrUpdate`** (round-trip через `get`):
 * **`name`**, **`description`**, **`place`**, **`schedule`**, **`bookingDuration`**, **`timetableView`**,
 * **`registrationOpen`/`registrationClose`**, **`maxConsumerQuantity`**, **`needApproval`**, **`timeAlignment`**,
 * **`orderQuote`**, **`marginTime`**, **`buttonName`**, **`checkInAllCases`**, **`sessionDurationProperties`** (4 enum),
 * **`resourceGroupList`**, **`stepDescriptionList`**, **`participateFieldRequirements`**, **`checkinPermission`**, **`priceInfo.settings[].priceProperties`**,
 * **`numeratorInfo`**, **`executorIdList`**, **`executorUsagePercent`**, **`id`**, **`image`**,
 * **`caseActionList`** (базовый набор `CaseActionPresets.base` с текстами `defaultCaseActionPresetTexts`, поясом
 * услуги, одной строковой заменой напоминания и одним исключённым действием; после чтения проверяются число действий,
 * отсутствие исключённого, текст замены и `TIME_ZONE` с подписью языка в каждой языковой записи).
 *
 * Без `TorrowItemKeysExcludedFromItemWriteBody`: `meta`, `personalInfo`, `groupInfo`, `publicityType`,
 * `searchMode`, `anyoneAccess`, `tags`, `solutionData`, `uniqueName`, `blockInfo`, `masterInfo`,
 * `integrationIds`, `childItemStats`, `feedbackOptions`.
 *
 * Не в теле create:
 * - **`appendixList`** — не прогонялось на service create;
 * - **`behaviorSettings`** — не входит в тело `POST`: `services.create` пишет настройки второй записью тегов
 *   (`PUT …/tags`); создание с настройками — **`booking/via-wizard/cancel-deadline.ts`**, чтение и изменение —
 *   **`services-behavior-settings.ts`**;
 * - **`placeId`** — нужен id сущности;
 * - **`loyaltyTransactionPropertiesList`** — нужен `loyaltySystemId`;
 * - **`sessionDurationProperties`** числовые subfields — не при `Sum` / риск strip;
 * - **`priceInfo`**, **`rating`** — read-only / серверный агрегат;
 * - **`schedule.calendarId`**, **`schedule.scheduleRangeExceptions`** — зависимость / 500 на create (calendars);
 * - **`priceInfo.settings[].priceProperties`**: `expences`, `takePrice`, `taxAmount`, `paymentProviderPropertiesList`, `prepayment`, `taxRate`.
 *
 * Под-поля **`PriceProperties`**: subset как **`cases-create-extended.ts`**.
 *
 * Аватар — через **`prepareAndUploadFiles`**: создать с **`Bot.jpg`** → заменить на **`Bot-yellow.jpg`** → снять
 * (`patch`). После каждого шага байты (или отсутствие) аватара сверяются через **`storage.getImageInfo`**.
 * Если байты загружает клиент (MCP-агент), см. **`services-file-upload-urls.ts`** (`prepareFileUploadUrls`).
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 * **`profileId`** — query к `create` из `profiles.list`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  type ServiceItemForCreateOrUpdate,
  CaseActionPresetKey,
  CaseActionTemplateFlag,
  CaseActionText,
  CaseActionTextKind,
  findCaseActions,
  getResourceGroupIdFromStep,
  getServiceType,
  InformationFieldRequirementType,
  InformationFieldType,
  ServiceType,
  SessionPrecisionType,
  TimetableViewType,
  UsageType,
  UserAccessLevel,
} from "@torrow/sdk-client";
import { CaseActionPresets, ServiceBuilder } from "@torrow/sdk-client/builders";
import { defaultCaseActionPresetTexts } from "@torrow/sdk-case-action-texts";
import {
  assertExampleSavedMatchesServer,
  exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid,
} from "../_shared/assert-example-data.js";
import { assertFileInfoBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const IMAGE_NAME = "Bot.jpg";
const REPLACEMENT_IMAGE_NAME = "Bot-yellow.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";

/** Пояс услуги для текстов уведомлений: footer покажет время заказа в нём с подписью языка записи. */
const SERVICE_TIME_ZONE = {
  id: "Asia/Yekaterinburg",
  label: {
    ru: "Екб",
    en: "YEKT",
  },
};

/** Замена напоминания клиенту (ru): одна строка уходит во все каналы фразы; en остаётся из каталога. */
const REMINDER_TEXT = "SDK: напоминаем о вашем заказе.";

function buildServiceScheduleWindow(): {
  schedule: NonNullable<ServiceItemForCreateOrUpdate["schedule"]>;
} {
  const beginning = new Date();
  beginning.setUTCDate(beginning.getUTCDate() + 1);
  beginning.setUTCHours(9, 0, 0, 0);
  const ending = new Date(beginning.getTime());
  ending.setUTCHours(18, 0, 0, 0);

  return {
    schedule: {
      scheduleRanges: [{ name: "SDK service availability", beginning, ending }],
    },
  };
}

/** Поля формы create услуги RegisterOnTime (без id/image — добавляются после upload). */
function buildServiceExtended(refs: { executorProfileId: string }): ServiceItemForCreateOrUpdate {
  const { schedule } = buildServiceScheduleWindow();

  return {
    name: "SDK services-create-extended",
    description: "Полное тело ServiceItemForCreateOrUpdate (SDK example).",
    place: "Москва",
    schedule,
    bookingDuration: 3600,

    // «Вид расписания по умолчанию» → Day (тот же индекс, что calendarViewIndex).
    timetableView: TimetableViewType.Day,
    registrationOpen: 86400,
    registrationClose: 3600,
    maxConsumerQuantity: 1,
    executorIdList: [refs.executorProfileId],
    needApproval: true,
    timeAlignment: 3600,
    orderQuote: 1,

    // Перерыв между заказами, секунды: 0 — без перерыва, 900 — 15 минут.
    marginTime: 0,
    executorUsagePercent: 0.75,

    // Надпись кнопки записи на странице услуги; не больше 50 символов (emoji — один) — длину проверяет сервер.
    buttonName: "Записаться",
    checkInAllCases: false,
    participateFieldRequirements: {
      commentFieldName: "Комментарий",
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
      ],
    },
    numeratorInfo: {
      firstSequenceNumber: 1,
      lastSequenceNumber: 9999,
      stepSequenceNumber: 1,
      resetDateCron: "0 0 1 1 *",
      fullNumberExpression: "{n}",
    },
    priceInfo: {
      settings: [
        {
          priceProperties: {
            currencyCode: "RUB",
            priceWithoutDiscount: 2000,
            discount: 500,
            salePrice: 1500,
          },
        },
      ],
    },
    checkinPermission: {
      userAccessLevel: UserAccessLevel.Authenticated,
      consumerMinTimeSecBetweenCasesInService: 0,
    },

    // Уведомления заказа — базовый набор с поясом услуги (без timeZone footer берёт Europe/Moscow / «Мск»), заменой
    // напоминания и без уведомления исполнителю о смене адреса.
    caseActionList: CaseActionPresets.base({
      languages: ["ru", "en"],
      texts: defaultCaseActionPresetTexts,
      timeZone: SERVICE_TIME_ZONE,
      overrides: { ru: { [CaseActionPresetKey.CustomerOrderReminder]: REMINDER_TEXT } },
      actions: { [CaseActionPresetKey.ExecutorOrderPlaceChanged]: false },
    }),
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
    userAgent: "torrow-sdk-example/services-create-extended",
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

  // 3. Id услуги — до create: аватар загружается в puturl именно этой услуги, прикрепить его можно только к ней.
  const serviceId = client.services.generateId(profileId);
  let serviceCreated = false;

  try {
    // 4. prepareAndUploadFiles загружает новый файл и возвращает фрагмент { image: { id } }; услугу он не сохраняет.
    // Если create ниже не удастся, загруженный файл останется непривязанным (SDK его не удаляет).
    const createFiles = await client.services.prepareAndUploadFiles(serviceId, {
      body: imageBytes,
      fileName: IMAGE_NAME,
      contentType: IMAGE_CONTENT_TYPE,
    });
    if (!createFiles.image) {
      throw new Error("prepareAndUploadFiles(create): новый файл должен стать image");
    }
    console.log("prepareAndUploadFiles(create):", JSON.stringify(createFiles));

    // 5. Create: расширенные поля + id + фрагмент аватара.
    const serviceDraft: ServiceItemForCreateOrUpdate = {
      ...buildServiceExtended({ executorProfileId: profileId }),
      id: serviceId,
      ...createFiles,
    };
    const built = ServiceBuilder.create(serviceDraft)
      .withType(ServiceType.RegisterOnTime, {
        sessionPrecisionType: SessionPrecisionType.DateTime,
      })
      .addTimeStep()
      .addResourceStep({
        key: "specialist",
        groupName: "Специалист",
        usageType: UsageType.Rent,
        minResources: 1,
        maxResources: 1,
        maxTotalAmount: 1,
        quickFilterTags: ["мастер"],
      })
      .build();
    const draft = built.body;
    const created = await client.services.create(draft, { profileId });
    serviceCreated = true;
    console.log("create:", JSON.stringify(summarizeExampleResult(created)));

    // 6. Прочитать и сверить отправленное тело с get.
    const read = await client.services.get(serviceId);
    console.log("get:", JSON.stringify(summarizeExampleResult(read)));
    assertExampleSavedMatchesServer(
      draft,
      read,
      [exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid({ subtreeContext: "services-create-extended" })],
      "services-create-extended",
    );
    if (getServiceType(read) !== ServiceType.RegisterOnTime) {
      throw new Error("services-create-extended: сервер вернул неожиданный тип услуги");
    }
    const resourceStep = read.stepDescriptionList?.find((step) => getResourceGroupIdFromStep(step));
    if (getResourceGroupIdFromStep(resourceStep ?? {}) !== built.resourceGroupIds.specialist) {
      throw new Error("services-create-extended: id группы не совпал с параметром ресурсного шага");
    }

    console.log("Поля после create совпадают с ответом get (рекурсивно по поддереву draft).");

    // Действия заказа: сохранены 10 из 11 (одно исключено), в каждой языковой записи — пояс услуги и подпись
    // своего языка.
    const savedActions = read.caseActionList ?? [];
    if (savedActions.length !== 10) {
      throw new Error("services-create-extended: ожидалось 10 действий заказа");
    }
    if (findCaseActions(savedActions, CaseActionPresetKey.ExecutorOrderPlaceChanged).length) {
      throw new Error("services-create-extended: исключённое действие ExecutorOrderPlaceChanged сохранено");
    }

    // Строковая замена напоминания — во всех каналах ru, en — из каталога.
    const [reminder] = findCaseActions(savedActions, CaseActionPresetKey.CustomerOrderReminder);
    const reminderTexts = (language: string) =>
      (reminder?.notificationProperties?.deliveryChannelMessageList ?? []).map(
        (message) =>
          message.multiLanguageMessage?.languageMessageList?.find((variant) => variant.languageList?.[0] === language)
            ?.text ?? "",
      );
    if (
      reminderTexts("ru").length === 0 ||
      reminderTexts("ru").some((text) => !text.includes(REMINDER_TEXT)) ||
      reminderTexts("en").some((text) => text.includes(REMINDER_TEXT))
    ) {
      throw new Error("services-create-extended: замена напоминания не применилась к ru-текстам");
    }
    for (const action of savedActions) {
      for (const message of action.notificationProperties?.deliveryChannelMessageList ?? []) {
        for (const variant of message.multiLanguageMessage?.languageMessageList ?? []) {
          const parsed = CaseActionText.parse(variant.text ?? "");
          const flags = parsed.kind === CaseActionTextKind.Standard ? parsed.flags : [];
          const label = variant.languageList?.[0] === "en" ? SERVICE_TIME_ZONE.label.en : SERVICE_TIME_ZONE.label.ru;
          const zoneFlag = flags.find((flag) => flag.flag === CaseActionTemplateFlag.TimeZone);
          const labelFlag = flags.find((flag) => flag.flag === CaseActionTemplateFlag.TimeZoneName);
          if (zoneFlag?.value !== SERVICE_TIME_ZONE.id || labelFlag?.value !== label) {
            throw new Error("services-create-extended: в тексте уведомления нет пояса услуги");
          }
        }
      }
    }
    console.log("caseActionList: 10 действий с поясом услуги и заменой напоминания — OK");

    // 7. Скачать аватар после create и сравнить байты с Bot.jpg.
    await assertFileInfoBytes(
      await client.services.storage.getImageInfo(serviceId),
      imageBytes,
      "services-create-extended/image-after-create",
    );

    // 8. Заменить аватар: current нужен, чтобы prepareAndUploadFiles знал текущий image. Новый файл → новый { id },
    // patch (GET + полный PUT с CAS по версии) записывает только image.
    const beforeReplace = await client.services.get(serviceId);
    const replaceFiles = await client.services.prepareAndUploadFiles(
      serviceId,
      { body: replacementBytes, fileName: REPLACEMENT_IMAGE_NAME, contentType: IMAGE_CONTENT_TYPE },
      { current: beforeReplace },
    );
    if (!replaceFiles.image || replaceFiles.image.id === beforeReplace.image?.id) {
      throw new Error("prepareAndUploadFiles(replace): ожидаем новый image");
    }
    const replaced = await client.services.patch(serviceId, replaceFiles);
    console.log("patch(replace):", JSON.stringify({ changed: replaced.changed }));
    await assertFileInfoBytes(
      await client.services.storage.getImageInfo(serviceId),
      replacementBytes,
      "services-create-extended/image-after-replace",
    );

    // 9. Снять аватар: пустой набор при существующем current.image даёт image: null.
    const beforeRemove = await client.services.get(serviceId);
    const removeFiles = await client.services.prepareAndUploadFiles(serviceId, null, { current: beforeRemove });
    if (removeFiles.image !== null) {
      throw new Error("prepareAndUploadFiles(remove): ожидаем image: null");
    }
    await client.services.patch(serviceId, removeFiles);
    if ((await client.services.storage.getImageInfo(serviceId)) !== null) {
      throw new Error("services-create-extended: аватар не снят");
    }
    console.log("image after remove: null — OK");
  } finally {
    if (serviceCreated) {
      try {
        const deletedCount = await client.services.delete(serviceId);
        console.log(`cleanup delete: removed ${deletedCount} item(s)`);
      } catch (error) {
        console.error(`cleanup service ${serviceId}:`, error);
      }
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
