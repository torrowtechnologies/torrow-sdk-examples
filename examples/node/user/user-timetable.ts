/**
 * Расписание текущего пользователя — `client.user.calendars.getTimetable`.
 *
 * OpenAPI: `PUT /api/v1/user/timetable` (тело `TimetableFilter`, query take/visibility/…).
 *
 * Сценарий: окно 14 дней → sample слотов (без mutate).
 *
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { TimetableDetailsVisibility } from "@torrow/sdk-client";

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/user-timetable",
  });

  // 1. Расписание пользователя на ближайшие 14 дней.
  const from = new Date();
  const to = new Date(from.getTime() + 14 * 24 * 60 * 60 * 1000);
  const slots = await client.user.calendars.getTimetable(
    { from, to, strictlyInTimeRange: false },
    { take: 40, skip: 0, visibility: TimetableDetailsVisibility.Time },
  );
  console.log(
    "getTimetable:",
    JSON.stringify({
      from: from.toISOString(),
      to: to.toISOString(),
      count: slots.length,
      sample: slots.slice(0, 8).map((s) => ({
        name: s.name?.slice(0, 48) ?? null,
        caseState: s.caseState ?? null,
        beginDate: s.beginDate instanceof Date ? s.beginDate.toISOString() : null,
        endDate: s.endDate instanceof Date ? s.endDate.toISOString() : null,
        itemIdPrefix: s.itemObject?.id ? `${s.itemObject.id.slice(0, 8)}…` : null,
      })),
    }),
  );
  console.log("user-timetable: OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
