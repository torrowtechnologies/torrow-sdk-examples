/**
 * расписание календаря — `client.calendars.getTimetable` (`PUT .../calendars/{id}/timetable`).
 *
 * Создаёт календарь → временное событие (`cases.create` с `calendarId`) → `getTimetable`
 * (14 дней, `take: 40`, `visibility: Time`) + проверка слота → удаляет событие и календарь.
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  TimetableDetailsVisibility,
  type CalendarItemForCreateOrUpdate,
  type CaseItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const beginDate = new Date(Date.now() + 2 * 60 * 60 * 1000);
const endDate = new Date(beginDate.getTime() + 60 * 60 * 1000);

// Временный календарь для getTimetable
const calendarDraft: CalendarItemForCreateOrUpdate = {
  name: "SDK calendars-get-timetable (temp)",
  description: "Temporary calendar for getTimetable example.",
};

// Временное событие, которое попадает в расписание календаря
const caseDraft: CaseItemForCreateOrUpdate = {
  name: "SDK calendars-get-timetable case (temp)",
  description: "Temporary case for calendar getTimetable example.",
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
    userAgent: "torrow-sdk-example/calendars-get-timetable",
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

  // Расписание календаря (getTimetable, 14 дней)
  const from = new Date();
  const to = new Date(from.getTime() + 14 * 24 * 60 * 60 * 1000);
  const slots = await client.calendars.getTimetable(
    calendarId,
    { from, to, strictlyInTimeRange: false },
    { take: 40, visibility: TimetableDetailsVisibility.Time },
  );
  const matched = slots.find((s) => s.itemObject?.id === caseId || s.name === caseDraft.name);
  if (!matched) {
    throw new Error(`getTimetable: событие ${caseId} не найдено в ${slots.length} слот(ах) календаря ${calendarId}`);
  }
  const slotBeginMs = matched.beginDate instanceof Date ? matched.beginDate.getTime() : null;
  const slotEndMs = matched.endDate instanceof Date ? matched.endDate.getTime() : null;
  if (slotBeginMs !== beginDate.getTime() || slotEndMs !== endDate.getTime()) {
    throw new Error(
      `getTimetable: даты слота не совпали — expected ${beginDate.toISOString()}…${endDate.toISOString()}, ` +
        `actual ${matched.beginDate instanceof Date ? matched.beginDate.toISOString() : matched.beginDate}…` +
        `${matched.endDate instanceof Date ? matched.endDate.toISOString() : matched.endDate}`,
    );
  }
  console.log(
    JSON.stringify({
      calendarId,
      caseId,
      count: slots.length,
      matchedName: matched.name ?? null,
      matchedBeginDate: matched.beginDate instanceof Date ? matched.beginDate.toISOString() : matched.beginDate,
      matchedEndDate: matched.endDate instanceof Date ? matched.endDate.toISOString() : matched.endDate,
    }),
  );

  // Удаление временного события и календаря
  const deletedCaseCount = await client.cases.delete(caseId);
  console.log(`delete case: removed ${deletedCaseCount} item(s)`);
  const deletedCalendarCount = await client.calendars.delete(calendarId);
  console.log(`delete calendar: removed ${deletedCalendarCount} item(s)`);
  console.log("calendars-get-timetable: create calendar → create case → getTimetable → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
