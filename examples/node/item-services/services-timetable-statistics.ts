/**
 * Агрегаты расписания услуги — create → `getTimetableStatistics` → delete.
 *
 * Тело запроса — продуктовые bucket’ы (`buildOrderStyleTimetableStatisticsRequest`),
 * как в `contacts-timetable-statistics` / `calendars-timetable-statistics`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";
import type { ServiceItemForCreateOrUpdate } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { buildOrderStyleTimetableStatisticsRequest } from "../_shared/timetable-statistics-request.js";

// Временная услуга для getTimetableStatistics
const draft: ServiceItemForCreateOrUpdate = {
  name: "SDK services-timetable-statistics (temp)",
  description: "Temporary service for timetable statistics.",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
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
    userAgent: "torrow-sdk-example/services-timetable-statistics",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Создание временной услуги
  const created = await client.services.create(draft, { profileId });
  const serviceId = created.id;
  if (!serviceId) {
    throw new Error("create: в ответе нет id услуги");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // Статистика расписания (getTimetableStatistics) — реальные bucket’ы
  const body = buildOrderStyleTimetableStatisticsRequest([serviceId]);
  const resp = await client.services.getTimetableStatistics(body);
  console.log(JSON.stringify(summarizeExampleResult(resp)));

  // Удаление временной услуги
  const deletedCount = await client.services.delete(serviceId);
  console.log(`delete: removed ${deletedCount} item(s)`);
  console.log("services-timetable-statistics: create → getTimetableStatistics → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
