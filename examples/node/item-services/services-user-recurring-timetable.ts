/**
 * Две области Timetable: собственная серия пользователя и сохранённое событие услуги.
 * @exampleMutates true
 * Все предметные ID получаются через SDK; после проверки временные элементы удаляются.
 */
import {
  TimetableDetailsVisibility,
  CheckInScheduleType,
  AvailabilityTime,
  CaseParticipantType,
  CaseType,
  ServiceType,
  ShowCaseInTimetableType,
  TimetableExpansionKind,
  getFreeCheckInSlots,
  type CaseItemForCreateOrUpdate,
  type InformationFieldValues,
  type CreateOrderReq,
  type InformationFieldType,
  type ServiceItemForCreateOrUpdate,
  type TimetableCase,
} from "@torrow/sdk-client";
import {
  ServiceBuilder,
  expandRecurringTimetableCases,
  type TimetableVirtualOccurrence,
} from "@torrow/sdk-client/builders";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS, EXAMPLE_CLIENT_FIELD_VALUES } from "../_shared/service-client-fields.js";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const HOUR_MS = 60 * 60 * 1000;
/** Зона участника заказа; на разворачивание Timetable не влияет (cron и `weeklyCron` считаются в UTC). */
const PARTICIPANT_TIME_ZONE = "Europe/Moscow";
const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK mixed Timetable service (temp)",
  description: "Temporary service for a mixed Timetable example.",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

/**
 * Значения обязательных полей клиента для заказа: сервер не создаёт заказ без всех обязательных полей участника
 * (`NOT_ALL_REQUIRED_FIELDS_PROVIDED`). Тип и подпись совпадают с требованием услуги.
 */
const consumerContactInformation: InformationFieldValues = {
  fields: EXAMPLE_CLIENT_FIELD_VALUES.map((field) => ({
    participationFieldType: field.participationFieldType as InformationFieldType,
    name: field.name ?? null,
    value: field.value ?? null,
  })),
};

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/services-user-recurring-timetable",
  });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один профиль текущего пользователя.");
  }

  // Рабочий день услуги и серия заданы абсолютными моментами; UI-округление здесь не применяется.
  const windowFrom = new Date();
  windowFrom.setUTCDate(windowFrom.getUTCDate() + 1);
  windowFrom.setUTCHours(9, 0, 0, 0);
  const windowEnd = new Date(windowFrom);
  windowEnd.setUTCHours(18, 0, 0, 0);
  const beginning = new Date(windowFrom.getTime() + HOUR_MS);
  const ending = new Date(beginning.getTime() + 30 * 60_000);
  const lastSeriesBeginning = new Date(beginning.getTime() + 2 * HOUR_MS);
  const lastSeriesEnding = new Date(lastSeriesBeginning.getTime() + 30 * 60_000);
  const configuredService = ServiceBuilder.create({
    ...serviceDraft,
    schedule: {
      scheduleRanges: [
        {
          beginning: windowFrom,
          ending: windowEnd,
        },
      ],
    },
  })
    .withType(ServiceType.RegisterOnTime, { defaultDuration: 1800 })
    .addTimeStep()
    .build().body;
  const recurringDraft: CaseItemForCreateOrUpdate = {
    name: "SDK mixed Timetable series (temp)",
    caseType: CaseType.RepeatedTime,
    createSingleCases: false,

    // Даты события — границы всей серии: endDate — конец последнего появления, иначе позже первого сервер её не покажет.
    beginDate: beginning,
    endDate: lastSeriesEnding,
    schedule: {
      scheduleRanges: [
        {
          beginning,
          ending,
          recurringConditions: {
            repeatInterval: 3600,
            weeklyCron: "*",
            beginDate: beginning,
            endDate: lastSeriesBeginning,
          },
        },
      ],
    },
  };

  let serviceId: string | null = null;
  let seriesId: string | null = null;
  let serviceCaseId: string | null = null;
  let caseWriteUnconfirmed = false;
  let primaryError: unknown;
  const cleanupErrors: unknown[] = [];
  let confirmedCaseDeletes = 0;
  let confirmedServiceDelete = false;
  let orderCancelConfirmed = false;

  try {
    const service = await client.services.create(configuredService, { profileId });
    if (!service.id) {
      throw new Error("services.create вернул ответ без ID: нужна ручная проверка состояния.");
    }
    serviceId = service.id;

    caseWriteUnconfirmed = true;
    const series = await client.cases.create(recurringDraft, {
      profileId,
      checkIn: {},
    });
    if (!series.id) {
      throw new Error("Создание серии не подтвердило ID: нужна ручная проверка состояния.");
    }
    seriesId = series.id;
    caseWriteUnconfirmed = false;

    // Прямой cases.create не сохранил serviceId, а createSession на пустой услуге дал HTTP 500.
    // Создаём настоящий заказ настроенной услуги по выбранному сервером свободному слоту.
    const available = await client.services.getCheckInSchedule(serviceId, {
      resourceIdList: [],
      timePeriod: {
        from: windowFrom,
        to: windowEnd,
      },
      type: CheckInScheduleType.FreeTimeSlots,
      take: 100,
    });
    const slot = getFreeCheckInSlots(available)[0];
    if (!slot?.from || !slot.to || slot.from < windowFrom || slot.to > windowEnd) {
      throw new Error("Сервер не вернул пригодный свободный слот услуги в рабочем окне.");
    }
    const orderDraft: CreateOrderReq = {
      profileId,
      orderInfo: {
        timePeriod: {
          from: slot.from,
          to: slot.to,
        },
        comment: "Temporary SDK mixed Timetable order",
      },
      checkInProperties: [
        {
          profileId,
          caseParticipantType: CaseParticipantType.Consumer,
          availabilityTime: AvailabilityTime.Free,
          showCaseInTimetableType: ShowCaseInTimetableType.All,
          participantTimeZone: PARTICIPANT_TIME_ZONE,
          contactInformation: consumerContactInformation,
        },
      ],
    };
    caseWriteUnconfirmed = true;
    const order = await client.services.createOrder(serviceId, orderDraft);
    if (!order.order?.id) {
      throw new Error("Создание заказа не подтвердило ID: нужна ручная проверка состояния.");
    }
    serviceCaseId = order.order.id;
    caseWriteUnconfirmed = false;

    // Отдельный readback доказывает, какие Case действительно сохранены сервером.
    const [savedSeries, savedServiceCase] = await Promise.all([
      client.cases.get(seriesId),
      client.cases.get(serviceCaseId),
    ]);
    if (savedSeries.id !== seriesId || savedServiceCase.id !== serviceCaseId) {
      throw new Error("Не подтверждён readback временных Case.");
    }
    if (savedServiceCase.serviceId !== serviceId) {
      throw new Error("Сервер не сохранил serviceId события услуги; live-связь Timetable не подтверждена.");
    }

    const filter = {
      from: windowFrom,
      to: windowEnd,
      strictlyInTimeRange: false,
    };
    const take = 100;
    const readPages = async (read: (skip: number) => Promise<TimetableCase[]>): Promise<TimetableCase[]> => {
      const all: TimetableCase[] = [];
      for (let page = 0; page < 50; page += 1) {
        const rows = await read(page * take);
        all.push(...rows);
        if (rows.length < take) {
          return all;
        }
      }

      throw new Error("Превышен предел страниц Timetable; полнота списка не подтверждена.");
    };
    const confirmedServiceId = serviceId;
    const [userRows, serviceRows] = await Promise.all([
      readPages((skip) =>
        client.user.calendars.getTimetable(filter, {
          visibility: TimetableDetailsVisibility.View,
          take,
          skip,
        }),
      ),
      readPages((skip) =>
        client.services.getTimetable(confirmedServiceId, filter, {
          visibility: TimetableDetailsVisibility.View,
          take,
          skip,
        }),
      ),
    ]);
    const userSeries = userRows.find((row) => row.itemObject?.id === seriesId);
    const serviceStored = serviceRows.find((row) => row.itemObject?.id === serviceCaseId);
    if (!userSeries?.schedule?.scheduleRanges?.length) {
      throw new Error("Timetable пользователя не вернул собственную серию с расписанием.");
    }
    if (!serviceStored) {
      throw new Error("Timetable услуги не вернул собственное сохранённое событие.");
    }

    // Массив сформирован вызывающим кодом из двух независимых серверных областей.
    // Зона для разворачивания не нужна: интервал, cron и чередование недель (`weeklyCron`) считаются в UTC.
    const mixedRows = [userSeries, serviceStored];
    const entries = expandRecurringTimetableCases(mixedRows, { from: windowFrom, to: windowEnd });
    const virtual = entries.filter(
      (entry): entry is TimetableVirtualOccurrence =>
        entry.kind === TimetableExpansionKind.VirtualOccurrence && entry.seriesId === seriesId,
    );
    const stored = entries.find(
      (entry) => entry.kind === TimetableExpansionKind.StoredCase && entry.caseId === serviceCaseId,
    );
    if (virtual.length !== 3 || !stored) {
      throw new Error("Смешанный результат не содержит ожидаемые виртуальные и сохранённую строки.");
    }
    if (virtual.some((entry, index) => entry.beginDate.getTime() !== beginning.getTime() + index * HOUR_MS)) {
      throw new Error("Виртуальные интервалы серии не сохранили точные даты.");
    }
    console.log(
      `user Timetable: ${userRows.length}; service Timetable: ${serviceRows.length}; ` +
        `virtual: ${virtual.length}; stored: 1.`,
    );
  } catch (error: unknown) {
    primaryError = error;
  }

  // Очищаем только элементы с подтверждённым ID; неопределённый результат записи требует ручной проверки.
  if (serviceCaseId) {
    try {
      await client.cases.cancelCase(serviceCaseId, {
        profileId,
        userMessage: "Очистка временного SDK-примера",
      });
      orderCancelConfirmed = true;
    } catch (error: unknown) {
      cleanupErrors.push(error);
    }
  }
  for (const caseId of [serviceCaseId, seriesId]) {
    if (caseId) {
      try {
        const deleted = await client.cases.delete(caseId);
        if (deleted < 1) {
          throw new Error(`Сервер не подтвердил удаление Case ${caseId}.`);
        }
        confirmedCaseDeletes += 1;
      } catch (error: unknown) {
        cleanupErrors.push(error);
      }
    }
  }
  if (serviceId && !caseWriteUnconfirmed && confirmedCaseDeletes === (serviceCaseId ? 2 : seriesId ? 1 : 0)) {
    try {
      const deleted = await client.services.delete(serviceId);
      if (deleted < 1) {
        throw new Error("Сервер не подтвердил удаление услуги.");
      }
      confirmedServiceDelete = true;
    } catch (error: unknown) {
      cleanupErrors.push(error);
    }
  }
  if (confirmedCaseDeletes > 0 || confirmedServiceDelete) {
    console.log(
      `Очистка подтверждена: Case ${confirmedCaseDeletes}, заказ отменён ${orderCancelConfirmed ? 1 : 0}, услуга ${confirmedServiceDelete ? 1 : 0}.`,
    );
  }
  if (primaryError) {
    for (const error of cleanupErrors) {
      console.error("Очистка временных элементов также завершилась ошибкой:", error);
    }
    throw primaryError;
  }
  if (cleanupErrors.length > 0) {
    throw cleanupErrors[0];
  }
  console.log("services-user-recurring-timetable: readback, mixed expansion and cleanup — OK");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
