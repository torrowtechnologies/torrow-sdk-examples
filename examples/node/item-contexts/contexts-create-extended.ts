/**
 * Создание контекста: **`name`**, **`description`**, **`color`**, пресет-иконка приложения Torrow
 * (`ContextIconPreset` → SVG → `image`).
 * Иконка ставится через **`prepareAndUploadFiles`** (формат не проверяется, SVG принимается как есть): создать с пресетом
 * Home → заменить пресетом Botanical → снять (`patch`). После каждого шага байты SVG (или отсутствие иконки)
 * сверяются через **`storage.getImageInfo`**, пресет — через `parseContextIconPresetFromImage`.
 *
 * Произвольный JPEG/PNG тоже можно передать в `prepareAndUploadFiles` — пресет не обязателен.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**). **`profileId`** — query к `create` из `profiles.list`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  ContextIconPreset,
  buildContextIconSvgBytes,
  getContextIconPresetFileName,
  parseContextIconPresetFromImage,
  type ContextItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import {
  assertExampleSavedMatchesServer,
  exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid,
} from "../_shared/assert-example-data.js";
import { assertFileInfoBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const ICON_PRESET = ContextIconPreset.Home;
const REPLACEMENT_ICON_PRESET = ContextIconPreset.Botanical;
const ICON_COLOR = "#2E7D32";
const IMAGE_CONTENT_TYPE = "image/svg+xml";

/** Writable-поля формы контекста (без id/image — после upload). */
function buildContextExtended(): ContextItemForCreateOrUpdate {
  return {
    name: "SDK contexts-create-extended",
    description: "Полное тело ContextItemForCreateOrUpdate (SDK example).",
    color: ICON_COLOR,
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
    userAgent: "torrow-sdk-example/contexts-create-extended",
  });

  // 1. SVG пресетов: исходный и замена.
  const imageBytes = buildContextIconSvgBytes(ICON_PRESET, { color: ICON_COLOR });
  const imageFileName = getContextIconPresetFileName(ICON_PRESET);
  const replacementBytes = buildContextIconSvgBytes(REPLACEMENT_ICON_PRESET, { color: ICON_COLOR });
  const replacementFileName = getContextIconPresetFileName(REPLACEMENT_ICON_PRESET);

  // 2. Профиль — query `profileId` у create.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // 3. Id контекста — до create: иконка загружается в puturl именно этого контекста.
  const contextId = client.contexts.generateId(profileId);
  let contextCreated = false;

  try {
    // 4. prepareAndUploadFiles загружает новый файл в puturl контекста и возвращает фрагмент { image: { id } };
    // элемент он не сохраняет. Если create не удастся, файл останется непривязанным (SDK его не удаляет).
    const createFiles = await client.contexts.prepareAndUploadFiles(contextId, {
      body: imageBytes,
      fileName: imageFileName,
      contentType: IMAGE_CONTENT_TYPE,
    });
    if (!createFiles.image) {
      throw new Error("prepareAndUploadFiles(create): новый файл должен стать image");
    }
    console.log("prepareAndUploadFiles(create):", JSON.stringify(createFiles));

    // 5. Create: поля формы + id + фрагмент иконки.
    const draft: ContextItemForCreateOrUpdate = {
      ...buildContextExtended(),
      id: contextId,
      ...createFiles,
    };
    const created = await client.contexts.create(draft, { profileId });
    contextCreated = true;
    console.log("create:", JSON.stringify(summarizeExampleResult(created)));

    // 6. Прочитать и сверить; пресет восстанавливается из image.fileName.
    const read = await client.contexts.get(contextId);
    console.log("get:", JSON.stringify(summarizeExampleResult(read)));
    assertExampleSavedMatchesServer(
      draft,
      read,
      [exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid({ subtreeContext: "contexts-create-extended" })],
      "contexts-create-extended",
    );
    console.log("Поля после create совпадают с ответом get (рекурсивно по поддереву draft).");

    const parsedPreset = parseContextIconPresetFromImage(read.image);
    if (parsedPreset !== ICON_PRESET) {
      throw new Error(
        `parseContextIconPresetFromImage: expected ${ICON_PRESET}, actual ${parsedPreset ?? "undefined"} ` +
          `(fileName=${read.image?.fileName ?? "null"})`,
      );
    }
    console.log(`preset from image.fileName: ${parsedPreset}`);

    // 7. Скачать аватар после create и сравнить байты с загруженным файлом.
    await assertFileInfoBytes(
      await client.contexts.storage.getImageInfo(contextId),
      imageBytes,
      "contexts-create-extended/image-after-create",
    );

    // 8. Заменить аватар: current нужен, чтобы prepareAndUploadFiles знал текущий image. Новый файл → новый { id },
    // patch (GET + полный PUT с CAS по версии) записывает только image.
    const beforeReplace = await client.contexts.get(contextId);
    const replaceFiles = await client.contexts.prepareAndUploadFiles(
      contextId,
      { body: replacementBytes, fileName: replacementFileName, contentType: IMAGE_CONTENT_TYPE },
      { current: beforeReplace },
    );
    if (!replaceFiles.image || replaceFiles.image.id === beforeReplace.image?.id) {
      throw new Error("prepareAndUploadFiles(replace): ожидаем новый image");
    }
    const replaced = await client.contexts.patch(contextId, replaceFiles);
    console.log("patch(replace):", JSON.stringify({ changed: replaced.changed }));
    await assertFileInfoBytes(
      await client.contexts.storage.getImageInfo(contextId),
      replacementBytes,
      "contexts-create-extended/image-after-replace",
    );

    // Имя файла замены задаёт новый пресет: приложение восстанавливает иконку по fileName.
    const replacedPreset = parseContextIconPresetFromImage((await client.contexts.get(contextId)).image);
    if (replacedPreset !== REPLACEMENT_ICON_PRESET) {
      throw new Error(`parseContextIconPresetFromImage after replace: ${replacedPreset ?? "undefined"}`);
    }
    console.log(`preset after replace: ${replacedPreset}`);

    // 9. Снять аватар: пустой набор при существующем current.image даёт image: null.
    const beforeRemove = await client.contexts.get(contextId);
    const removeFiles = await client.contexts.prepareAndUploadFiles(contextId, null, { current: beforeRemove });
    if (removeFiles.image !== null) {
      throw new Error("prepareAndUploadFiles(remove): ожидаем image: null");
    }
    await client.contexts.patch(contextId, removeFiles);
    if ((await client.contexts.storage.getImageInfo(contextId)) !== null) {
      throw new Error("contexts-create-extended: аватар не снят");
    }
    console.log("image after remove: null — OK");
  } finally {
    // 10. Удаляем только подтверждённо созданный контекст; ошибка очистки не скрывает первичную ошибку.
    if (contextCreated) {
      try {
        const deletedCount = await client.contexts.delete(contextId);
        console.log(`cleanup delete: removed ${deletedCount} item(s)`);
      } catch (error) {
        console.error(`cleanup context ${contextId}:`, error);
      }
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
