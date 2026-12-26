/**
 * личный список календарей — `client.calendars.list` (`GET /api/v1/calendars/personallist`).
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Сессия (FileTokenStorage + openExampleAuthSession) + личный список календарей
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/calendars-list-personal",
  });

  // Страница личного списка: items — не больше take, hasMore — есть ли следующая страница (skip + take).
  const { items, hasMore } = await client.calendars.list({ take: 50 });
  console.log(
    JSON.stringify({
      count: items.length,
      hasMore,
      sampleIds: items.slice(0, 5).map((c) => (c.id ? `${c.id.slice(0, 8)}…` : "?")),
    }),
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
