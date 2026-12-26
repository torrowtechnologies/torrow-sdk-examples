/**
 * создать календарь — `client.calendars.create` → `get` + сверка полей.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { CalendarViewType, type CalendarItemForCreateOrUpdate } from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Данные для создания календаря
const draft: CalendarItemForCreateOrUpdate = {
  name: "SDK example calendar",
  description: "Hello from torrow-sdk-ts calendars-create example.",
  calendarViewIndex: CalendarViewType.Schedule,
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
    userAgent: "torrow-sdk-example/calendars-create",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Создание календаря; id для следующих шагов — из ответа create
  const created = await client.calendars.create(draft, { profileId });
  console.log(JSON.stringify(summarizeExampleResult(created)));

  // Чтение календаря после создания + сверка полей с draft
  const read = await client.calendars.get(created.id ?? "");
  console.log(JSON.stringify(summarizeExampleResult(read)));
  assertExampleDraftSubtreeMatchesRead(draft, read, { context: "calendars-create" });
  console.log("Календарь создан и прочитан успешно");

  // Удаление созданного календаря (без рекурсии и без прикреплённых вложенных элементов)
  const deletedCount = await client.calendars.delete(created.id ?? "");
  console.log(`cleanup delete: removed ${deletedCount} item(s)`);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
