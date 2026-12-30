/**
 * Повторяемое событие календаря: create → исходный Timetable → виртуальные появления.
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

const calendarDraft: CalendarItemForCreateOrUpdate = {
  name: "SDK recurring interval example (temp)",
  description: "Temporary calendar for recurring Timetable occurrences.",
};

async function main(): Promise<void> {
  // Авторизация использует только настройки сессии; предметные данные создаются ниже.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/calendars-recurring-interval",
  });

  // Профиль нужен серверу для создания календаря и события; ID получаем через публичный SDK.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один Профиль пользователя для примера повторяемого события.");
  }

  // Даты задаются при запуске, чтобы серия попадала в будущее окно независимо от дня запуска.
  const beginning = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const ending = new Date(beginning.getTime() + 30 * 60 * 1000);
  const windowEnd = new Date(beginning.getTime() + 3 * 60 * 60 * 1000);

  // Три появления: третье начинается через два часа после первого.
  const lastBeginning = new Date(beginning.getTime() + 2 * 60 * 60 * 1000);
  const lastEnding = new Date(ending.getTime() + 2 * 60 * 60 * 1000);
  const caseDraft: CaseItemForCreateOrUpdate = {
    name: "SDK recurring interval case (temp)",
    description: "Temporary interval series for Timetable example.",
    caseType: CaseType.RepeatedTime,
    createSingleCases: false,

    // Даты события — границы всей серии: вне их сервер не показывает её и не занимает время. Поэтому endDate — конец
    // последнего появления, а не первого.
    beginDate: beginning,
    endDate: lastEnding,
    schedule: {
      scheduleRanges: [
        {
          beginning,
          ending,
          recurringConditions: {
            repeatInterval: 3600,
            beginDate: beginning,

            // Окончание повтора включительно: появление, которое начинается в этот момент, — последнее.
            endDate: lastBeginning,
          },
        },
      ],
    },
  };

  let calendarId: string | null = null;
  let caseId: string | null = null;
  let caseCreateAttempted = false;
  let primaryError: unknown;
  let cleanupError: unknown;

  try {
    // Создание подтверждается ответом с ID; неопределённый результат записи не даёт права на слепую очистку.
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

    // View нужен для ID шаблона; при Time сервер может вернуть только занятость без itemObject.id.
    const rawCases = await client.calendars.getTimetable(
      calendarId,
      {
        from: beginning,
        to: windowEnd,
        strictlyInTimeRange: false,
      },
      {
        visibility: TimetableDetailsVisibility.View,
        take: 100,
      },
    );
    const rawSeries = rawCases.find((item) => item.itemObject?.id === caseId);
    if (!rawSeries?.schedule?.scheduleRanges?.length) {
      throw new Error("Сервер не вернул шаблон с расписанием; live-приёмка примера заблокирована.");
    }

    // Серию видно и с начала второго появления: её endDate — конец последнего. С endDate первого сервер бы её не вернул.
    const nextPeriodCases = await client.calendars.getTimetable(
      calendarId,
      {
        from: new Date(beginning.getTime() + 60 * 60 * 1000),
        to: windowEnd,
        strictlyInTimeRange: false,
      },
      {
        visibility: TimetableDetailsVisibility.View,
        take: 100,
      },
    );
    if (!nextPeriodCases.some((item) => item.itemObject?.id === caseId)) {
      throw new Error("Серии нет в расписании с начала второго появления: проверьте endDate события.");
    }

    // Серверная страница содержит исходную строку; появления вычисляются отдельным вызовом SDK.
    const entries = expandRecurringTimetableCases(rawCases, {
      from: beginning,
      to: windowEnd,
    });
    const appearances = entries.filter(
      (entry): entry is TimetableVirtualOccurrence =>
        entry.kind === TimetableExpansionKind.VirtualOccurrence && entry.seriesId === caseId,
    );
    const expectedBeginnings = [0, 1, 2].map((hour) => beginning.getTime() + hour * 60 * 60 * 1000);
    if (
      appearances.length !== expectedBeginnings.length ||
      appearances.some((entry, index) => entry.beginDate.getTime() !== expectedBeginnings[index])
    ) {
      throw new Error("Появления интервальной серии не совпали с точными ожидаемыми датами.");
    }
    console.log(`Серия ${caseId}: исходных строк ${rawCases.length}, виртуальных появлений ${appearances.length}.`);
  } catch (error: unknown) {
    primaryError = error;
  }

  // Удаляем только доказанно созданные элементы в обратном порядке зависимостей.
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
  console.log("calendars-recurring-interval: создание, чтение, разворачивание и очистка — OK");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
