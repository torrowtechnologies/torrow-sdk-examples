/**
 * Создать контекст — пресет-иконка через `prepareAndUploadFiles` → `create` → `get` + сверка → cleanup `delete`.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  ContextIconPreset,
  buildContextIconSvgBytes,
  getContextIconPresetFileName,
  type ContextItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const ICON_PRESET = ContextIconPreset.Health;
const ICON_COLOR = "#1565C0";

async function main(): Promise<void> {
  // Сессия + создание контекста
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/contexts-create",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Id до create: иконка загружается в puturl именно этого контекста.
  const contextId = client.contexts.generateId(profileId);
  let contextCreated = false;

  try {
    // SVG пресета → prepareAndUploadFiles: загружает файл и возвращает { image: { id } } для create.
    // Формат не проверяется: SVG иконок контекста принимается как есть.
    const iconFiles = await client.contexts.prepareAndUploadFiles(contextId, {
      body: buildContextIconSvgBytes(ICON_PRESET, { color: ICON_COLOR }),
      fileName: getContextIconPresetFileName(ICON_PRESET),
      contentType: "image/svg+xml",
    });
    console.log("prepareAndUploadFiles:", JSON.stringify(iconFiles));

    // Данные для создания контекста + фрагмент иконки
    const draft: ContextItemForCreateOrUpdate = {
      id: contextId,
      name: "SDK example context",
      description: "Hello from torrow-sdk-ts contexts-create example.",
      color: ICON_COLOR,
      ...iconFiles,
    };

    // Создание контекста
    const created = await client.contexts.create(draft, { profileId });
    contextCreated = true;
    console.log(JSON.stringify(summarizeExampleResult(created)));

    // Чтение контекста после создания + сверка полей с draft (включая image.id)
    const read = await client.contexts.get(contextId);
    console.log(JSON.stringify(summarizeExampleResult(read)));
    assertExampleDraftSubtreeMatchesRead(draft, read, { context: "contexts-create" });
    console.log("Контекст создан и прочитан успешно");
  } finally {
    // Удаление только подтверждённо созданного контекста (без рекурсии и прикреплённых вложенных элементов)
    if (contextCreated) {
      const deletedCount = await client.contexts.delete(contextId);
      console.log(`cleanup delete: removed ${deletedCount} item(s)`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
