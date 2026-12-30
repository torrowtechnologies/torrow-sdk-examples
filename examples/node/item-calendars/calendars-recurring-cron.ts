/**
 * Повторяемое событие с пятипольным cron: create → исходный Timetable → исключённое появление.
 * @exampleMutates true
 * Сессия: openExampleAuthSession; все предметные ID получает пример через SDK.
 */
import {
  TimetableDetailsVisibility,
  CaseType,
  TimetableExpansionKind,
  type CalendarItemForCreateOrUpdate,
  type CaseItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { expandRecurringTimetableCases, type TimetableVirtualOccurrence } from "@torrow/sdk-client/builders";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const DURATION_MS = 30 * 60 * 1000;
const CRON = "0 10 * * *";
const calendarDraft: CalendarItemForCreateOrUpdate = {
  name: "SDK recurring cron example (temp)",
  description: "Temporary calendar for a five-field cron series.",
};

async function main(): Promise<void> {
  // Сессия берётся из общего auth-helper; предметные ID и данные не читаются из env.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/calendars-recurring-cron",
  });

  // Профиль текущего пользователя нужен для создания временных элементов.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один Профиль пользователя для примера cron-серии.");
  }

  // Пять полей cron сервер вычисляет в UTC: берём позавтра 10:00, чтобы дата всегда была будущей.
  const now = new Date();
  const firstBegin = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 2, 10));
  const firstEnd = new Date(firstBegin.getTime() + DURATION_MS);
  const excludedBegin = new Date(firstBegin.getTime() + DAY_MS);
  const excludedEnd = new Date(excludedBegin.getTime() + DURATION_MS);
  const windowEnd = new Date(firstBegin.getTime() + 3 * DAY_MS);

  // Серия длится три дня: последнее появление — на третий.
  const lastBegin = new Date(firstBegin.getTime() + 2 * DAY_MS);
  const lastEnd = new Date(lastBegin.getTime() + DURATION_MS);
  const caseDraft: CaseItemForCreateOrUpdate = {
    name: "SDK recurring cron case (temp)",
    description: "Temporary five-field cron series with one excluded interval.",
    caseType: CaseType.RepeatedTime,
    createSingleCases: false,

    // Даты события — границы всей серии: endDate — конец последнего появления, иначе в следующие дни сервер её не покажет.
    beginDate: firstBegin,
    endDate: lastEnd,
    schedule: {
      scheduleRanges: [
        {
          beginning: firstBegin,
          ending: firstEnd,
          recurringConditions: {
            cron: CRON,
            beginDate: firstBegin,

            // Окончание повтора включительно: появление, которое начинается в этот момент, — последнее.
            endDate: lastBegin,
          },
        },
      ],
      scheduleRangeExceptions: {
        excludedTimeRanges: [
          {
            begin: excludedBegin,
            end: excludedEnd,
          },
        ],
      },
    },
  };

  let calendarId: string | null = null;
  let caseId: string | null = null;
  let caseCreateAttempted = false;
  let primaryError: unknown;
  let cleanupError: unknown;

  try {
    // Только подтверждённый ID календаря позволяет создавать дочернюю серию и очищать её позднее.
    const calendar = await client.calendars.create(calendarDraft, { profileId });
    if (!calendar.id) {
      throw new Error("calendars.create вернул ответ без ID: требуется проверка состояния вручную.");
    }
    calendarId = calendar.id;

    caseCreateAttempted = true;
    const createdCase = await client.cases.create(caseDraft, {
      profileId,
      calendarId,
    });
    if (!createdCase.id) {
      throw new Error("cases.create вернул ответ без ID: требуется проверка состояния вручную.");
    }
    caseId = createdCase.id;

    // View нужен для ID серии: выдача Time может не содержать itemObject.id.
    const rawCases = await client.calendars.getTimetable(
      calendarId,
      {
        from: firstBegin,
        to: windowEnd,
        strictlyInTimeRange: false,
      },
      {
        visibility: TimetableDetailsVisibility.View,
        take: 100,
      },
    );
    const rawSeries = rawCases.find((row) => row.itemObject?.id === caseId);
    const returnedCron = rawSeries?.schedule?.scheduleRanges?.[0]?.recurringConditions?.cron;
    const returnedExceptions = rawSeries?.schedule?.scheduleRangeExceptions?.excludedTimeRanges;
    if (
      returnedCron !== CRON ||
      !returnedExceptions?.some(
        (range) => range.begin?.getTime() === excludedBegin.getTime() && range.end?.getTime() === excludedEnd.getTime(),
      )
    ) {
      throw new Error("Сервер не вернул шаблон cron с исключением; live-приёмка примера заблокирована.");
    }
    const rawBeforeExpansion = JSON.stringify(rawSeries);

    // Приложение явно вызывает helper после получения исходной страницы; серверный skip/take считает шаблоны.
    const entries = expandRecurringTimetableCases(rawCases, {
      from: firstBegin,
      to: windowEnd,
    });
    const appearances = entries.filter(
      (entry): entry is TimetableVirtualOccurrence =>
        entry.kind === TimetableExpansionKind.VirtualOccurrence && entry.seriesId === caseId,
    );
    const expectedStarts = [firstBegin.getTime(), lastBegin.getTime()];
    if (
      appearances.length !== expectedStarts.length ||
      appearances.some(
        (entry, index) =>
          entry.beginDate.getTime() !== expectedStarts[index] ||
          entry.endDate.getTime() !== expectedStarts[index] + DURATION_MS,
      ) ||
      appearances.some((entry) => entry.beginDate.getTime() === excludedBegin.getTime())
    ) {
      throw new Error("Виртуальные появления cron-серии или исключение не совпали с ожидаемыми датами.");
    }
    if (JSON.stringify(rawSeries) !== rawBeforeExpansion) {
      throw new Error("Helper изменил исходную строку Timetable.");
    }
    console.log(`Серия ${caseId}: исходных строк ${rawCases.length}, видимых появлений ${appearances.length}.`);
  } catch (error: unknown) {
    primaryError = error;
  }

  // Неопределённый результат create не разрешает слепой delete; при подтверждённом создании удаляем потомка первым.
  if (caseId) {
    try {
      const deletedCount = await client.cases.delete(caseId);
      if (deletedCount < 1) {
        throw new Error("Очистка события не подтверждена сервером.");
      }
    } catch (error: unknown) {
      cleanupError = error;
    }
  }
  if (calendarId && (!caseCreateAttempted || caseId) && !cleanupError) {
    try {
      const deletedCount = await client.calendars.delete(calendarId);
      if (deletedCount < 1) {
        throw new Error("Очистка календаря не подтверждена сервером.");
      }
    } catch (error: unknown) {
      cleanupError = error;
    }
  }
  if (primaryError) {
    if (cleanupError) {
      console.error("Очистка временных элементов также завершилась ошибкой:", cleanupError);
    }
    throw primaryError;
  }
  if (cleanupError) {
    throw cleanupError;
  }
  console.log("calendars-recurring-cron: создание, чтение, разворачивание и очистка — OK");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
