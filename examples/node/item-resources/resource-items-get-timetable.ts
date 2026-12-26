/**
 * Расписание ресурса — create → `getTimetable` + `getTimetableStatistics` → delete.
 *
 * Статистика — продуктовые bucket’ы (`buildOrderStyleTimetableStatisticsRequest`),
 * как в `contacts-timetable-statistics` / `calendars-timetable-statistics`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { TimetableDetailsVisibility, type ResourceItemForCreateOrUpdate } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { buildOrderStyleTimetableStatisticsRequest } from "../_shared/timetable-statistics-request.js";

// Временный ресурс для getTimetable / getTimetableStatistics
const draft: ResourceItemForCreateOrUpdate = {
  name: "SDK resource-items-get-timetable (temp)",
  description: "Temporary resource for getTimetable / getTimetableStatistics.",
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
    userAgent: "torrow-sdk-example/resource-items-get-timetable",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Создание временного ресурса
  const created = await client.resources.create(draft, { profileId });
  const resourceId = created.id;
  if (!resourceId) {
    throw new Error("create: в ответе нет id ресурса");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  const from = new Date();
  const to = new Date(from.getTime() + 3 * 24 * 60 * 60 * 1000);

  // Расписание ресурса (getTimetable)
  const slots = await client.resources.getTimetable(
    resourceId,
    { from, to, strictlyInTimeRange: true },
    { take: 30, visibility: TimetableDetailsVisibility.Time },
  );

  // Статистика расписания (getTimetableStatistics) — реальные bucket’ы
  const statsBody = buildOrderStyleTimetableStatisticsRequest([resourceId]);
  const stats = await client.resources.getTimetableStatistics(statsBody);
  console.log(JSON.stringify(summarizeExampleResult(stats)));

  console.log(
    JSON.stringify({
      resourceId,
      slotCount: slots.length,
      statsResponseGroups: stats.length,
    }),
  );

  // Удаление временного ресурса
  const deletedCount = await client.resources.delete(resourceId);
  console.log(`delete: removed ${deletedCount} item(s)`);
  console.log("resource-items-get-timetable: create → getTimetable/getTimetableStatistics → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
