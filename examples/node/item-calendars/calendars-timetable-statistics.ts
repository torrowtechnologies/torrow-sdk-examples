/**
 * статистика расписания календарей — `client.calendars.getTimetableStatistics`
 * (`POST /api/v1/calendars/timetable/statistics`).
 *
 * Создаёт календарь → временное событие (`cases.create` с `calendarId`) → `getTimetableStatistics`
 * (продуктовые bucket’ы как у контактов) + проверка `count` → delete.
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import type { CalendarItemForCreateOrUpdate, CaseItemForCreateOrUpdate } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import {
  buildOrderStyleTimetableStatisticsRequest,
  OrderStyleTimetableStatisticsBucket,
} from "../_shared/timetable-statistics-request.js";

const beginDate = new Date(Date.now() + 2 * 60 * 60 * 1000);
const endDate = new Date(beginDate.getTime() + 60 * 60 * 1000);

// Временный календарь для getTimetableStatistics
const calendarDraft: CalendarItemForCreateOrUpdate = {
  name: "SDK calendars-timetable-statistics (temp)",
  description: "Temporary calendar for timetable statistics example.",
};

// Временное событие, которое попадает в статистику расписания
const caseDraft: CaseItemForCreateOrUpdate = {
  name: "SDK calendars-timetable-statistics case (temp)",
  description: "Temporary case for calendar timetable statistics example.",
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
    userAgent: "torrow-sdk-example/calendars-timetable-statistics",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Создание временного календаря
  const createdCalendar = await client.calendars.create(calendarDraft, { profileId });
  const calendarId = createdCalendar.id;
  if (!calendarId) {
    throw new Error("create calendar: в ответе нет id календаря");
  }
  console.log("create calendar:", JSON.stringify(summarizeExampleResult(createdCalendar)));

  // Создание временного события в календаре
  const createdCase = await client.cases.create(caseDraft, { profileId, calendarId });
  const caseId = createdCase.id;
  if (!caseId) {
    throw new Error("create case: в ответе нет id события");
  }
  console.log("create case:", JSON.stringify(summarizeExampleResult(createdCase)));

  // Статистика расписания — bucket’ы как в contacts-timetable-statistics
  const body = buildOrderStyleTimetableStatisticsRequest([calendarId]);
  const resp = await client.calendars.getTimetableStatistics(body);
  console.log(JSON.stringify(summarizeExampleResult(resp)));

  // temp-событие (+2ч, TimeControlled) должно попасть в open order-today
  const openToday = resp[OrderStyleTimetableStatisticsBucket.todayOpen];
  const openTodayCount = openToday?.count ?? 0;
  if (openTodayCount < 1) {
    throw new Error(
      `getTimetableStatistics: ожидался count >= 1 в open order-today для события ${caseId} ` +
        `в календаре ${calendarId}, actual=${openTodayCount}`,
    );
  }
  console.log(
    JSON.stringify({
      calendarId,
      caseId,
      openTodayName: openToday?.name ?? null,
      openTodayCount,
    }),
  );

  // Удаление временного события и календаря
  const deletedCaseCount = await client.cases.delete(caseId);
  console.log(`delete case: removed ${deletedCaseCount} item(s)`);
  const deletedCalendarCount = await client.calendars.delete(calendarId);
  console.log(`delete calendar: removed ${deletedCalendarCount} item(s)`);
  console.log("calendars-timetable-statistics: create calendar → create case → getTimetableStatistics → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
