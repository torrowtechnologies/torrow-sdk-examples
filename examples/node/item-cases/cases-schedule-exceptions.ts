/**
 * Повторяемое событие по нечётным неделям: Schedules.range → отмена одного появления и перенос другого → Schedules.endAfter (закончить серию раньше); тот же Schedule у ресурсов и услуг.
 * Ресурсы и услуги пишут расписание так же: `resources.patch` / `services.patch`, поле `schedule`.
 * @exampleMutates true
 * Сессия: openExampleAuthSession; все предметные ID получает пример через SDK.
 */
import { strict as assert } from "node:assert";
import {
  CaseType,
  RecurrenceFrequency,
  RecurrenceWeekAlternation,
  RecurrenceWeekday,
  ScheduleExceptionKind,
  TimetableDetailsVisibility,
  TimetableExpansionKind,
  type CaseItem,
  type CaseItemForCreate,
  type Schedule,
  type TorrowClient,
} from "@torrow/sdk-client";
import { Schedules, expandRecurringTimetableCases, type TimetableVirtualOccurrence } from "@torrow/sdk-client/builders";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
const DURATION_MS = 60 * 60 * 1000;
/** Москва — UTC+3 без перехода на летнее время. */
const MOSCOW_OFFSET_MS = 3 * 60 * 60 * 1000;
/** Зона дней недели повтора; номера недель чередования (`weeklyCron`) идут от момента `firstWeekDate`, зона на них не влияет. */
const SERIES_TIME_ZONE = "UTC";
const CASE_NAME = "SDK schedule exceptions (temp)";

/** Ближайший понедельник 10:00 UTC не раньше чем через двое суток: все появления будущие. */
function firstMondayAt10Utc(now: Date): Date {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 2, 10));
  const daysToMonday = (8 - start.getUTCDay()) % 7;

  return new Date(start.getTime() + daysToMonday * DAY_MS);
}

/** Появления серии в окне по Timetable пользователя; строка серии ищется по ID события. */
async function readOccurrences(
  client: TorrowClient,
  caseId: string,
  from: Date,
  to: Date,
): Promise<TimetableVirtualOccurrence[]> {
  // View нужен для ID серии и schedule: выдача Time может их не содержать.
  const rows = await client.user.calendars.getTimetable(
    { from, to, strictlyInTimeRange: false },
    { visibility: TimetableDetailsVisibility.View, take: 100 },
  );
  assert.ok(
    rows.some((row) => row.itemObject?.id === caseId),
    "Timetable пользователя должен вернуть строку серии",
  );

  // Разворачивание локальное и без зоны: cron и чередование недель считаются в UTC, как на сервере.
  return expandRecurringTimetableCases(rows, { from, to }).filter(
    (entry): entry is TimetableVirtualOccurrence =>
      entry.kind === TimetableExpansionKind.VirtualOccurrence && entry.seriesId === caseId,
  );
}

function starts(occurrences: readonly TimetableVirtualOccurrence[]): string[] {
  return occurrences.map((occurrence) => occurrence.beginDate.toISOString());
}

async function main(): Promise<void> {
  // Сессия и профиль — единственный внешний контекст; событие сценарий создаёт сам (без календаря: лимит личных элементов).
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/cases-schedule-exceptions" });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временного события");
  }

  // Серия: понедельники 10:00–11:00 UTC по нечётным неделям от первой (недели 1, 3, 5, 7 → +0, +2, +4, +6 недель).
  const beginning = firstMondayAt10Utc(new Date());
  const ending = new Date(beginning.getTime() + DURATION_MS);
  const windowEnd = new Date(beginning.getTime() + 7 * WEEK_MS);
  const lastEnding = new Date(ending.getTime() + 6 * WEEK_MS);

  // Первая неделя начинается в момент firstWeekDate. Как приложение Torrow, берём полночь понедельника у владельца
  // (Москва): неделя идёт с понедельника по воскресенье по московскому времени, а не с 00:00 UTC.
  const mondayUtcMidnight = Date.UTC(beginning.getUTCFullYear(), beginning.getUTCMonth(), beginning.getUTCDate());
  const firstWeekDate = new Date(mondayUtcMidnight - MOSCOW_OFFSET_MS);
  const schedule: Schedule = {
    scheduleRanges: [
      Schedules.range({
        name: "Odd-week Monday",
        beginning,
        ending,
        repeat: {
          frequency: RecurrenceFrequency.Weekly,
          weekdays: [RecurrenceWeekday.Monday],
          timeZone: SERIES_TIME_ZONE,
          endDate: windowEnd,
          weeks: { alternation: RecurrenceWeekAlternation.Odd, firstWeekDate },
        },
      }),
    ],
  };

  // createSingleCases: false — серия хранится одной строкой с schedule, появления вычисляются.
  const body: CaseItemForCreate = {
    name: CASE_NAME,
    caseType: CaseType.RepeatedTime,
    createSingleCases: false,

    // Даты события — границы всей серии: endDate — конец последнего появления (неделя 7), иначе в следующие недели сервер
    // серию не покажет.
    beginDate: beginning,
    endDate: lastEnding,
    schedule,
  };
  const expectedSeries = [0, 2, 4, 6].map((week) => new Date(beginning.getTime() + week * WEEK_MS).toISOString());

  let caseId: string | undefined;
  let primaryError: unknown;
  try {
    // Создатель — участник события (checkIn): серия попадает в его Timetable.
    const created: CaseItem = await client.cases.create(body, { profileId, checkIn: {} });
    caseId = created.id ?? undefined;
    if (!caseId) {
      throw new Error("cases.create не вернул id события: проверьте состояние вручную");
    }

    // 1. Прочитать серию: четыре появления по нечётным неделям.
    const before = await readOccurrences(client, caseId, beginning, windowEnd);
    assert.deepEqual(starts(before), expectedSeries, "появления серии до исключений");

    // 2. Отменить второе появление по его точным границам (одинаково для сервера и приложения)
    //    и перенести третье на день позже; длительность сохранится. Перенос сдвигает всё, что попадает в сутки
    //    от moveFrom; у серии раз в две недели в этих сутках только третье появление.
    const cancelled = before[1];
    const moveFrom = before[2].beginDate;
    const moveTo = new Date(moveFrom.getTime() + DAY_MS);
    const current = (await client.cases.get(caseId)).schedule;
    assert.ok(current, "событие-серия должно вернуть schedule");
    const updated = Schedules.withExceptions(current, [
      Schedules.cancel(cancelled.beginDate, cancelled.endDate),
      Schedules.move(moveFrom, moveTo),
    ]);

    // 3. Записать расписание существующим patch (GET + запись с проверкой версии).
    await client.cases.patch(caseId, { schedule: updated });

    // 4. Разобрать прочитанное расписание: повтор и исключения в понятиях SDK.
    const savedSchedule = (await client.cases.get(caseId)).schedule;
    assert.ok(savedSchedule, "после patch событие должно вернуть schedule");
    const description = Schedules.describe(savedSchedule, { timeZone: SERIES_TIME_ZONE });
    assert.equal(description.ranges[0]?.repeat?.frequency, RecurrenceFrequency.Weekly, "повтор распознан");
    assert.equal(description.ranges[0]?.repeat?.weeks?.alternation, RecurrenceWeekAlternation.Odd, "нечётные недели");
    assert.deepEqual(
      description.exceptions.map((exception) =>
        exception.kind === ScheduleExceptionKind.Cancel
          ? [exception.kind, exception.begin.toISOString(), exception.end.toISOString()]
          : [exception.kind, exception.from.toISOString(), exception.to.toISOString()],
      ),
      [
        [ScheduleExceptionKind.Cancel, cancelled.beginDate.toISOString(), cancelled.endDate.toISOString()],
        [ScheduleExceptionKind.Move, moveFrom.toISOString(), moveTo.toISOString()],
      ],
      "сервер сохранил отмену и перенос",
    );

    // 5. Timetable после исключений: отменённого появления нет, перенесённое — на день позже.
    const after = await readOccurrences(client, caseId, beginning, windowEnd);
    assert.deepEqual(
      starts(after),
      [expectedSeries[0], moveTo.toISOString(), expectedSeries[3]],
      "появления серии после исключений",
    );
    assert.ok(
      after.every((occurrence) => occurrence.endDate.getTime() - occurrence.beginDate.getTime() === DURATION_MS),
      "длительность появлений сохранена",
    );

    // 6. Закончить серию раньше: последним остаётся третье появление. Его задают исходные границы, до переноса, — как в
    //    шаге 1. Результат endAfter — готовый вход patch: расписание и обе даты события с учётом переноса.
    await client.cases.patch(caseId, Schedules.endAfter(savedSchedule, before[2]));
    const ended = await readOccurrences(client, caseId, beginning, windowEnd);
    assert.deepEqual(starts(ended), [expectedSeries[0], moveTo.toISOString()], "появления законченной серии");
    console.log(
      `Серия ${caseId}: было ${before.length} появления, после исключений ${after.length}, в законченной ${ended.length}.`,
    );
  } catch (error: unknown) {
    primaryError = error;
  }

  // Очистка: только подтверждённо созданное событие; ошибка очистки не скрывает первичную.
  let cleanupError: unknown;
  if (caseId) {
    try {
      const deleted = await client.cases.delete(caseId);
      if (deleted < 1) {
        throw new Error("Очистка события не подтверждена сервером");
      }
    } catch (error: unknown) {
      cleanupError = error;
    }
  }
  if (primaryError) {
    if (cleanupError) {
      console.error("Очистка временного события также завершилась ошибкой:", cleanupError);
    }
    throw primaryError;
  }
  if (cleanupError) {
    throw cleanupError;
  }
  console.log("cases-schedule-exceptions: серия, отмена, перенос, разбор, окончание и очистка — OK");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
