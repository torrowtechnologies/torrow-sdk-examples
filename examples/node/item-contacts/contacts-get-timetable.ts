/**
 * расписание по контакту — `client.contacts.getTimetable` (`PUT .../contacts/{id}/timetable`).
 *
 * **Сессия:** см. **`examples/node/_shared/README.md`**. `contactId` — id первого профиля из `profiles.list`.
 * Диапазон дат и query (`take`, `visibility`) заданы в **`main`**.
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
    userAgent: "torrow-sdk-example/53-contacts-get-timetable",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const contactId = profiles[0]?.id;
  if (!contactId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  const from = new Date();
  const to = new Date(from.getTime() + 14 * 24 * 60 * 60 * 1000);
  const cases = await client.contacts.getTimetable(
    contactId,
    { from, to, strictlyInTimeRange: false },
    { take: 30, visibility: TimetableDetailsVisibility.View },
  );
  console.log(`contact=${profiles[0]?.name} (${contactId}), count=${cases.length}`);
  for (const c of cases.slice(0, 10)) {
    const begin = c.beginDate instanceof Date ? c.beginDate.toISOString() : String(c.beginDate ?? "");
    const end = c.endDate instanceof Date ? c.endDate.toISOString() : String(c.endDate ?? "");
    console.log(`${c.name ?? "(без названия)"} | ${begin} → ${end}`);
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
