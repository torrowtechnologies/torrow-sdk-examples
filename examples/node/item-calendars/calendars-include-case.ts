/**
 * добавить событие в календарь — `client.calendars.includeCase`
 * (`PUT /api/v1/calendars/{calendarId}/includecase`).
 *
 * Создаёт календарь и событие отдельно → `includeCase` → `getTimetable` + проверка → delete.
 * (Альтернатива: `cases.create(..., { calendarId })` — см. `calendars-get-timetable.ts`.)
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

const calendarDraft: CalendarItemForCreateOrUpdate = {
  name: "SDK calendars-include-case (temp)",
  description: "Temporary calendar for includeCase example.",
};

const caseDraft: CaseItemForCreateOrUpdate = {
  name: "SDK calendars-include-case case (temp)",
  description: "Temporary case included into calendar via includeCase.",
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
    userAgent: "torrow-sdk-example/calendars-include-case",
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

  // Создание события без привязки к календарю
  const createdCase = await client.cases.create(caseDraft, { profileId });
  const caseId = createdCase.id;
  if (!caseId) {
    throw new Error("create case: в ответе нет id события");
  }
  console.log("create case:", JSON.stringify(summarizeExampleResult(createdCase)));

  // Добавление события в календарь
  const includeResp = await client.calendars.includeCase(calendarId, [caseId], { profileId });
  console.log("includeCase:", JSON.stringify(summarizeExampleResult(includeResp)));

  // Проверка: событие видно в расписании календаря
  const from = new Date();
  const to = new Date(from.getTime() + 14 * 24 * 60 * 60 * 1000);
  const slots = await client.calendars.getTimetable(
    calendarId,
    { from, to, strictlyInTimeRange: false },
    { take: 40, visibility: TimetableDetailsVisibility.Time },
  );
  const matched = slots.find((s) => s.itemObject?.id === caseId || s.name === caseDraft.name);
  if (!matched) {
    throw new Error(
      `includeCase/getTimetable: событие ${caseId} не найдено в ${slots.length} слот(ах) календаря ${calendarId}`,
    );
  }
  console.log(
    JSON.stringify({
      calendarId,
      caseId,
      slotCount: slots.length,
      matchedName: matched.name ?? null,
    }),
  );

  // Cleanup
  const deletedCaseCount = await client.cases.delete(caseId);
  console.log(`delete case: removed ${deletedCaseCount} item(s)`);
  const deletedCalendarCount = await client.calendars.delete(calendarId);
  console.log(`delete calendar: removed ${deletedCalendarCount} item(s)`);
  console.log("calendars-include-case: create → includeCase → getTimetable → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
