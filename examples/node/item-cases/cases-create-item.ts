/**
 * создать событие (`CaseItem`) — `client.cases.create` → `get` + сверка полей → удаление.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import type { CaseItemForCreateOrUpdate } from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const beginDate = new Date(Date.now() + 2 * 60 * 60 * 1000);
const endDate = new Date(beginDate.getTime() + 60 * 60 * 1000);

// Данные для создания события
const draft: CaseItemForCreateOrUpdate = {
  name: "SDK example case",
  description: "Hello from torrow-sdk-ts cases-create-item example.",
  beginDate,
  endDate,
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
    userAgent: "torrow-sdk-example/cases-create-item",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Создание события
  const created = await client.cases.create(draft, { profileId });
  console.log(JSON.stringify(summarizeExampleResult(created)));

  // Чтение события после создания + сверка полей с draft
  const read = await client.cases.get(created.id ?? "");
  console.log(JSON.stringify(summarizeExampleResult(read)));
  assertExampleDraftSubtreeMatchesRead(draft, read, { context: "cases-create" });
  console.log("Событие создано и прочитано успешно");

  // Удаление созданного события (без рекурсии и без прикреплённых вложенных элементов)
  const deletedCount = await client.cases.delete(created.id ?? "");
  console.log(`cleanup delete: removed ${deletedCount} item(s)`);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
