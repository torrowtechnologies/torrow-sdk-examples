/**
 * создать ресурс — `client.resources.create` → `get` + сверка → удаление.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import type { ResourceItem, ResourceItemForCreateOrUpdate } from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Данные для создания ресурса
const draft: ResourceItemForCreateOrUpdate = {
  name: "SDK example resource",
  description: "Hello from torrow-sdk-ts resource-items-create example.",
};

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/resource-items-create",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Создание ресурса
  const created = await client.resources.create(draft, { profileId });
  console.log(JSON.stringify(summarizeExampleResult(created)));

  // Чтение ресурса после создания + сверка полей с draft
  const read: ResourceItem = await client.resources.get(created.id ?? "");
  console.log(JSON.stringify(summarizeExampleResult(read)));
  assertExampleDraftSubtreeMatchesRead(draft, read, { context: "resource-items-create" });
  console.log("Ресурс создан и прочитан успешно");

  // Удаление созданного ресурса (без рекурсии и без прикреплённых вложенных элементов)
  const deletedCount = await client.resources.delete(created.id ?? "");
  console.log(`cleanup delete: removed ${deletedCount} item(s)`);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
