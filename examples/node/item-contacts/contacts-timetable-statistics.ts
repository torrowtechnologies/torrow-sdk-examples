/**
 * агрегаты расписания в домене контактов — `client.contacts.getTimetableStatistics`
 * (`POST /api/v1/contacts/timetable/statistics`).
 *
 * **Сессия:** см. **`examples/node/_shared/README.md`**. `contactId` — id первого профиля из `profiles.list`.
 * Тело запроса — продуктовые bucket’ы (`buildOrderStyleTimetableStatisticsRequest`).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { buildOrderStyleTimetableStatisticsRequest } from "../_shared/timetable-statistics-request.js";

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/54-contacts-timetable-statistics",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const contactId = profiles[0]?.id;
  if (!contactId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  const body = buildOrderStyleTimetableStatisticsRequest([contactId]);
  const resp = await client.contacts.getTimetableStatistics(body);
  console.log(JSON.stringify(summarizeExampleResult(resp)));
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
