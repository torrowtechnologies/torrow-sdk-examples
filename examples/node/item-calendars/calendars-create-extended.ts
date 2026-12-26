/**
 * Создание календаря с полями формы приложения Torrow: **`name`**, **`description`**,
 * **`calendarViewIndex`** («Вид календаря», `CalendarViewType`: Day / Poster / Schedule)
 * и **`image`**. Серверное `scheduleRangeExceptions` не влияет на расписание календаря и скрыто предметным SDK.
 * Затем `get` + сверка. Аватар — через **`prepareAndUploadFiles`**: создать с **`Bot.jpg`** → заменить на
 * **`Bot-yellow.jpg`** → снять (`patch`); после каждого шага байты (или отсутствие) аватара сверяются через
 * **`storage.getImageInfo`**.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**). **`profileId`** — query к `create` из `profiles.list`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { type CalendarItemForCreateOrUpdate, CalendarViewType } from "@torrow/sdk-client";
import {
  assertExampleSavedMatchesServer,
  exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid,
} from "../_shared/assert-example-data.js";
import { assertFileInfoBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const IMAGE_NAME = "Bot.jpg";
const REPLACEMENT_IMAGE_NAME = "Bot-yellow.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";

/** Поля формы create календаря (без id/image — добавляются после upload). */
function buildCalendarExtended(): CalendarItemForCreateOrUpdate {
  return {
    name: "SDK calendars-create-extended",
    description: "Полное тело CalendarItemForCreateOrUpdate (SDK example).",

    // Явно выбираем расписание; без поля SDK выберет Day.
    calendarViewIndex: CalendarViewType.Schedule,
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
    userAgent: "torrow-sdk-example/calendars-create-extended",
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

  // 3. Id календаря — до create: аватар загружается в puturl именно этого календаря, прикрепить его можно только к нему.
  const calendarId = client.calendars.generateId(profileId);
  let calendarCreated = false;

  try {
    // 4. prepareAndUploadFiles загружает новый файл в puturl календаря и возвращает фрагмент { image: { id } };
    // элемент он не сохраняет. Если create не удастся, файл останется непривязанным (SDK его не удаляет).
    const createFiles = await client.calendars.prepareAndUploadFiles(calendarId, {
      body: imageBytes,
      fileName: IMAGE_NAME,
      contentType: IMAGE_CONTENT_TYPE,
    });
    if (!createFiles.image) {
      throw new Error("prepareAndUploadFiles(create): новый файл должен стать image");
    }
    console.log("prepareAndUploadFiles(create):", JSON.stringify(createFiles));

    // 5. Create: поля формы + id + фрагмент аватара.
    const draft: CalendarItemForCreateOrUpdate = {
      ...buildCalendarExtended(),
      id: calendarId,
      ...createFiles,
    };
    const created = await client.calendars.create(draft, { profileId });
    calendarCreated = true;
    console.log("create:", JSON.stringify(summarizeExampleResult(created)));

    // 6. Прочитать и сверить отправленное тело с get.
    const read = await client.calendars.get(calendarId);
    console.log("get:", JSON.stringify(summarizeExampleResult(read)));
    assertExampleSavedMatchesServer(
      draft,
      read,
      [exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid({ subtreeContext: "calendars-create-extended" })],
      "calendars-create-extended",
    );
    console.log("Поля после create совпадают с ответом get (рекурсивно по поддереву draft).");

    // 7. Скачать аватар после create и сравнить байты с загруженным файлом.
    await assertFileInfoBytes(
      await client.calendars.storage.getImageInfo(calendarId),
      imageBytes,
      "calendars-create-extended/image-after-create",
    );

    // 8. Заменить аватар: current нужен, чтобы prepareAndUploadFiles знал текущий image. Новый файл → новый { id },
    // patch (GET + полный PUT с CAS по версии) записывает только image.
    const beforeReplace = await client.calendars.get(calendarId);
    const replaceFiles = await client.calendars.prepareAndUploadFiles(
      calendarId,
      { body: replacementBytes, fileName: REPLACEMENT_IMAGE_NAME, contentType: IMAGE_CONTENT_TYPE },
      { current: beforeReplace },
    );
    if (!replaceFiles.image || replaceFiles.image.id === beforeReplace.image?.id) {
      throw new Error("prepareAndUploadFiles(replace): ожидаем новый image");
    }
    const replaced = await client.calendars.patch(calendarId, replaceFiles);
    console.log("patch(replace):", JSON.stringify({ changed: replaced.changed }));
    await assertFileInfoBytes(
      await client.calendars.storage.getImageInfo(calendarId),
      replacementBytes,
      "calendars-create-extended/image-after-replace",
    );

    // 9. Снять аватар: пустой набор при существующем current.image даёт image: null.
    const beforeRemove = await client.calendars.get(calendarId);
    const removeFiles = await client.calendars.prepareAndUploadFiles(calendarId, null, { current: beforeRemove });
    if (removeFiles.image !== null) {
      throw new Error("prepareAndUploadFiles(remove): ожидаем image: null");
    }
    await client.calendars.patch(calendarId, removeFiles);
    if ((await client.calendars.storage.getImageInfo(calendarId)) !== null) {
      throw new Error("calendars-create-extended: аватар не снят");
    }
    console.log("image after remove: null — OK");
  } finally {
    // 10. Удаляем только подтверждённо созданный календарь (без рекурсии и прикреплённых вложенных элементов);
    // ошибка очистки не скрывает первичную ошибку сценария.
    if (calendarCreated) {
      try {
        const deletedCount = await client.calendars.delete(calendarId);
        console.log(`cleanup delete: removed ${deletedCount} item(s)`);
      } catch (error) {
        console.error(`cleanup calendar ${calendarId}:`, error);
      }
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
