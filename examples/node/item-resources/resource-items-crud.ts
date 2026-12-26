/**
 * CRUD ресурса — `client.resources.create` → `get` → `update` → `get` → `delete`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import type { ResourceItemForCreateOrUpdate } from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Данные для создания ресурса
const createdResource: ResourceItemForCreateOrUpdate = {
  name: "SDK resource-items-crud (create)",
  description: "Hello from torrow-sdk-ts resource-items-crud example.",
};

// Данные для обновления ресурса
const updatedResource: ResourceItemForCreateOrUpdate = {
  name: "SDK resource-items-crud (updated)",
  description: "Updated body from resource-items-crud example.",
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
    userAgent: "torrow-sdk-example/resource-items-crud",
  });

  // Получение серверного default или первого доступного профиля для участия в элементе
  const defaultProfile = await client.user.profiles.getDefault();
  const profileId = defaultProfile?.id;
  if (!profileId) {
    throw new Error("Нет доступного профиля пользователя или у него отсутствует id. Создай профиль в приложении.");
  }

  // Создание ресурса
  const created = await client.resources.create(createdResource, { profileId });
  const resourceId = created.id;
  if (!resourceId) {
    throw new Error("create: в ответе нет id ресурса");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // Чтение ресурса после создания + сверка полей с createdResource
  const readAfterCreate = await client.resources.get(resourceId);
  console.log("get (after create):", JSON.stringify(summarizeExampleResult(readAfterCreate)));

  // Проверяем, что элемент создан с выбранным доступным профилем.
  if (readAfterCreate.personalInfo?.profileId !== profileId) {
    throw new Error("create: профиль участия не совпадает с выбранным профилем");
  }
  assertExampleDraftSubtreeMatchesRead(createdResource, readAfterCreate, { context: "resource-items-crud/create" });

  // Обновление ресурса телом updatedResource
  const resourceToUpdate: ResourceItemForCreateOrUpdate = {
    ...readAfterCreate,
    ...updatedResource,
  };
  const updated = await client.resources.update(resourceToUpdate, {
    versionToCheck: readAfterCreate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log("update:", JSON.stringify(summarizeExampleResult(updated)));

  // Чтение ресурса после обновления + сверка с updatedResource
  const readAfterUpdate = await client.resources.get(resourceId);
  console.log("get (after update):", JSON.stringify(summarizeExampleResult(readAfterUpdate)));
  assertExampleDraftSubtreeMatchesRead(updatedResource, readAfterUpdate, { context: "resource-items-crud/update" });

  // Удаление созданного ресурса (без рекурсии и без прикреплённых вложенных элементов)
  const deletedCount = await client.resources.delete(resourceId, {
    versionToCheck: readAfterUpdate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log(`delete: removed ${deletedCount} item(s)`);
  if (deletedCount !== 1) {
    throw new Error("delete: ожидалось удаление одного временного элемента");
  }
  console.log("resource-items-crud: create → read → update → read → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
