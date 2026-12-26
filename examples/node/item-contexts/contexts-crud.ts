/**
 * CRUD контекста — `client.contexts.create` → `get` → `update` → `get` → `delete`.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 * Тела create/update и `id` контекста — в коде; `id` берётся из ответа **`create`**.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import type { ContextItemForCreateOrUpdate } from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Данные для создания контекста
const createdContext: ContextItemForCreateOrUpdate = {
  name: "SDK contexts-crud (create)",
  description: "Hello from torrow-sdk-ts contexts-crud example.",
};

// Данные для обновления контекста
const updatedContext: ContextItemForCreateOrUpdate = {
  name: "SDK contexts-crud (updated)",
  description: "Updated body from contexts-crud example.",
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
    userAgent: "torrow-sdk-example/contexts-crud",
  });

  // Получение серверного default или первого доступного профиля для участия в элементе
  const defaultProfile = await client.user.profiles.getDefault();
  const profileId = defaultProfile?.id;
  if (!profileId) {
    throw new Error("Нет доступного профиля пользователя или у него отсутствует id. Создай профиль в приложении.");
  }

  // Создание контекста
  const created = await client.contexts.create(createdContext, { profileId });
  const contextId = created.id;
  if (!contextId) {
    throw new Error("create: в ответе нет id контекста");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // Чтение контекста после создания + сверка полей с createdContext
  const readAfterCreate = await client.contexts.get(contextId);
  console.log("get (after create):", JSON.stringify(summarizeExampleResult(readAfterCreate)));

  // Проверяем, что элемент создан с выбранным доступным профилем.
  if (readAfterCreate.personalInfo?.profileId !== profileId) {
    throw new Error("create: профиль участия не совпадает с выбранным профилем");
  }
  assertExampleDraftSubtreeMatchesRead(createdContext, readAfterCreate, { context: "contexts-crud/create" });

  // Обновление контекста телом updatedContext
  const contextToUpdate: ContextItemForCreateOrUpdate = {
    ...readAfterCreate,
    ...updatedContext,
  };
  const updated = await client.contexts.update(contextToUpdate, {
    versionToCheck: readAfterCreate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log("update:", JSON.stringify(summarizeExampleResult(updated)));

  // Чтение контекста после обновления + сверка с updatedContext
  const readAfterUpdate = await client.contexts.get(contextId);
  console.log("get (after update):", JSON.stringify(summarizeExampleResult(readAfterUpdate)));
  assertExampleDraftSubtreeMatchesRead(updatedContext, readAfterUpdate, { context: "contexts-crud/update" });

  // Удаление созданного контекста (без рекурсии и без прикреплённых вложенных элементов)
  const deletedCount = await client.contexts.delete(contextId, {
    versionToCheck: readAfterUpdate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log(`delete: removed ${deletedCount} item(s)`);
  if (deletedCount !== 1) {
    throw new Error("delete: ожидалось удаление одного временного элемента");
  }
  console.log("contexts-crud: create → read → update → read → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
