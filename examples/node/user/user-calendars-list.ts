/**
 * Подключённые календари пользователя — `client.user.calendars.list`.
 *
 * OpenAPI: `GET /api/v1/user/calendars` → `UserCalendar[]` (`integrationId`).
 * Это не CRUD item-календарей (`client.calendars.*`), а список интеграций учётки.
 *
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/user-calendars-list",
  });

  // 1. Список подключённых календарей (интеграций) пользователя.
  const calendars = await client.user.calendars.list();
  console.log(
    "listCalendars:",
    JSON.stringify({
      count: calendars.length,
      sample: calendars.slice(0, 10).map((c) => ({
        integrationIdPrefix: c.integrationId ? `${c.integrationId.slice(0, 12)}…` : null,
      })),
    }),
  );
  console.log("user-calendars-list: OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
