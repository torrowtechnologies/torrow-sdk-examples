/**
 * Тело `getTimetableStatistics` в стиле продуктовых агрегатов контакта
 * (`order-week` / `order-today`×2 / `order-future` / `order-fail`).
 */
import { CaseState, CaseType, type GetTimetableStatisticsRequest } from "@torrow/sdk-client";

/** Старт календарных суток Europe/Moscow (UTC+3 → `…T21:00:00.000Z` предыдущего UTC-дня). */
export function startOfMoscowDay(d: Date): Date {
  const mskMs = d.getTime() + 3 * 60 * 60 * 1000;
  const day = new Date(mskMs);

  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) - 3 * 60 * 60 * 1000);
}

/**
 * Индексы в `timetableStatisticsReqList` / ответе `getTimetableStatistics`
 * после {@link buildOrderStyleTimetableStatisticsRequest}.
 */
export const OrderStyleTimetableStatisticsBucket = {
  weekDone: 0,
  todayDone: 1,
  /** Open today (`from: now` → `tomorrowStart`) — сюда попадают TimeControlled «через N часов». */
  todayOpen: 2,
  futureOpen: 3,
  failState: 4,
} as const;

/** Реальный набор bucket’ов статистики расписания (как в UI/контактах). */
export function buildOrderStyleTimetableStatisticsRequest(
  itemIdList: string[],
  now: Date = new Date(),
): GetTimetableStatisticsRequest {
  const todayStart = startOfMoscowDay(now);
  const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
  const weekAgoStart = new Date(todayStart.getTime() - 7 * 24 * 60 * 60 * 1000);
  const weekAheadEnd = new Date(tomorrowStart.getTime() + 7 * 24 * 60 * 60 * 1000);
  const epoch = new Date(0);

  const doneStates = [
    CaseState.Completed,
    CaseState.Closed,
    CaseState.TimeControlled,
    CaseState.TaskCompleted,
  ] as const;
  const openStates = [
    CaseState.Verifying,
    CaseState.Waiting,
    CaseState.Processing,
    CaseState.TaskNotCompleted,
    CaseState.TimeControlled,
  ] as const;
  const failStates = [
    CaseState.Verifying,
    CaseState.Waiting,
    CaseState.Processing,
    CaseState.TaskNotCompleted,
  ] as const;

  return {
    timetableStatisticsReqList: [
      {
        itemIdList,
        name: "order-week",
        timetableFilterList: [
          {
            from: weekAgoStart,
            to: todayStart,
            caseStateList: [...doneStates],
            strictlyInTimeRange: true,
          },
        ],
      },
      {
        itemIdList,
        name: "order-today",
        timetableFilterList: [
          {
            from: todayStart,
            to: now,
            caseStateList: [...doneStates],
            strictlyInTimeRange: true,
          },
        ],
      },
      {
        itemIdList,
        name: "order-today",
        timetableFilterList: [
          {
            from: now,
            to: tomorrowStart,
            caseStateList: [...openStates],
            strictlyInTimeRange: true,
          },
        ],
      },
      {
        itemIdList,
        name: "order-future",
        timetableFilterList: [
          {
            from: tomorrowStart,
            to: weekAheadEnd,
            caseStateList: [...openStates],
            strictlyInTimeRange: true,
          },
        ],
      },
      {
        itemIdList,
        name: "order-fail",
        timetableFilterList: [
          {
            from: epoch,
            to: now,
            caseStateList: [...failStates],
            caseTypeList: [CaseType.State],
            strictlyInTimeRange: true,
          },
        ],
      },
    ],
  };
}
