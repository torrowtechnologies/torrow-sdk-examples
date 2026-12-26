import {
  CheckInScheduleType,
  AvailabilityTime,
  BookingWizardStepKind,
  CaseParticipantType,
  expandBookingWizardSteps,
  type InformationFieldType,
  getFreeCheckInSlots,
  isServiceOrderConflictError,
  ServiceType,
  ShowCaseInTimetableType,
  UsageType,
  type InformationFieldValue,
  type CreateOrderReq,
  type TicketState,
  type TorrowClient,
} from "@torrow/sdk-client";
import { type KnownServiceType } from "@torrow/sdk-client/builders";
import {
  computeDesiredOrderWindow,
  DemoBookingTimePick,
  requireExampleId,
  resolveDemoProfileId,
  type CreatedDemoService,
  type DemoBookingChoice,
  type DemoBookingPlan,
  type DemoServiceResource,
} from "./demo-service.js";
import { EXAMPLE_CLIENT_FIELD_VALUES } from "./service-client-fields.js";

export interface BookViaOrderApiOptions {
  /** Rent DateTime: длина интервала; default 60. */
  intervalMinutes?: number;
  /** Rent Date: длина в днях; default 1. */
  intervalDays?: number;
  /**
   * Явный интервал (например begin/end успешного заказа для overlap-verify).
   * Иначе plan time / firstSlot / Rent desired window.
   */
  timePeriod?: { from: Date; to: Date };
  signal?: AbortSignal;
}

export interface BookViaOrderApiResult {
  caseId: string;
  beginDate?: Date | null;
  endDate?: Date | null;
  /** Интервал, ушедший в createOrder (для overlap/alt verify). */
  timePeriod?: { from: Date; to: Date };
  salePrice?: number | null;
  /** Состояние билета покупателя, найденного владельцем услуги; нет билета — `undefined`. */
  ticketState?: TicketState;
  /** Есть ли у билета ссылка оплаты (сам URL не выводится: может содержать параметры провайдера). */
  paymentUrlAvailable: boolean;
}

interface ExpectedOrderFacts {
  durationSeconds?: number;
  salePrice?: number;
  baseSalePrice?: number;
  resourceSalePrices: Map<string, number>;
}

type ResourceList = NonNullable<CreateOrderReq["resourceList"]>;

/** firstSlot order ≠ wizard слот — допустимо; order берёт check-in FreeTimeSlots. */
function resolveResourceList(created: CreatedDemoService, plan: DemoBookingPlan): ResourceList {
  const list: ResourceList = [];
  for (const choice of plan) {
    if (choice.kind !== BookingWizardStepKind.Resource && choice.kind !== BookingWizardStepKind.Payment) {
      continue;
    }
    const entry = created.resources.get(choice.resourceKey);
    if (!entry) {
      throw new Error(`Ресурс плана не создан: ${choice.resourceKey}.`);
    }
    const groupId = created.groupIds.get(entry.resource.groupKey);
    if (!groupId) {
      throw new Error(`Группа ресурса не создана: ${entry.resource.groupKey}.`);
    }
    list.push({
      resourceId: requireExampleId(entry.item, `Ресурс ${choice.resourceKey}`),
      resourceGroupId: groupId,
      amount: choice.kind === BookingWizardStepKind.Resource ? (choice.amount ?? 1) : 1,
    });
  }

  return list;
}

/**
 * Поля участника из шага Consumer плана; без них — значения {@link EXAMPLE_CLIENT_FIELD_VALUES} под требования
 * услуги по умолчанию: сервер не создаёт заказ без всех обязательных полей участника.
 */
function resolveConsumerFields(plan: DemoBookingPlan): InformationFieldValue[] {
  const consumer = plan.find(
    (choice): choice is Extract<DemoBookingChoice, { kind: BookingWizardStepKind.Consumer }> =>
      choice.kind === BookingWizardStepKind.Consumer,
  );

  return consumer?.fields?.length ? consumer.fields : [...EXAMPLE_CLIENT_FIELD_VALUES];
}

function buildOrderBody(
  profileId: string,
  resourceList: ResourceList,
  timePeriod: { from: Date; to: Date } | undefined,
  comment: string,
  consumerFields?: InformationFieldValue[],
): CreateOrderReq {
  return {
    profileId,
    orderInfo: timePeriod ? { timePeriod, comment } : { comment },
    resourceList: resourceList.length ? resourceList : undefined,
    checkInProperties: [
      {
        profileId,
        caseParticipantType: CaseParticipantType.Consumer,
        availabilityTime: AvailabilityTime.Free,
        showCaseInTimetableType: ShowCaseInTimetableType.All,
        participantTimeZone: "Europe/Moscow",
        comment,

        // Обязательные поля участника сервер проверяет по наличию; контакт для чека при оплате SDK в
        // services.createOrder не проверяет — его передаёт клиент.
        ...(consumerFields
          ? {
              contactInformation: {
                fields: consumerFields.map((field) => ({
                  participationFieldType: field.participationFieldType as InformationFieldType,
                  name: field.name ?? null,
                  value: field.value ?? null,
                })),
              },
            }
          : {}),
      },
    ],
  };
}

function calculateExpectedOrderFacts(
  created: CreatedDemoService,
  selected: ResourceList,
  timePeriod: { from: Date; to: Date } | undefined,
): ExpectedOrderFacts {
  const { spec } = created;
  const selectedDefinitions = selected.map((selection) => {
    const entry = [...created.resources.values()].find((candidate) => candidate.item.id === selection.resourceId);
    if (!entry) {
      throw new Error(`Не найдено описание ресурса ${selection.resourceId}.`);
    }

    return { resource: entry.resource, item: entry.item, amount: selection.amount ?? 1 };
  });
  let durationSeconds: number | undefined;
  if (spec.serviceType !== ServiceType.Appeal) {
    if (spec.serviceType === ServiceType.Rent || spec.serviceType === ServiceType.AutoRent) {
      if (!timePeriod) {
        throw new Error("Для аренды не выбран интервал.");
      }
      durationSeconds = (timePeriod.to.getTime() - timePeriod.from.getTime()) / 1000;
    } else {
      durationSeconds = spec.defaultDuration ?? 0;
      for (const selectedResource of selectedDefinitions) {
        const group = spec.groups.find((candidate) => candidate.key === selectedResource.resource.groupKey);
        if (group?.usageType === UsageType.Specification || group?.usageType === UsageType.Sale) {
          durationSeconds += (selectedResource.resource.duration ?? 0) * selectedResource.amount;
        }
      }
      if (durationSeconds === 0) {
        durationSeconds = Math.max(0, ...selectedDefinitions.map((item) => item.resource.duration ?? 0));
      }
    }
  }

  const hasPrice = spec.servicePrice != null || selectedDefinitions.some((item) => item.resource.price != null);
  let salePrice = hasPrice ? (spec.servicePrice ?? 0) : undefined;
  const resourceSalePrices = new Map<string, number>();
  if (salePrice != null) {
    for (const selectedResource of selectedDefinitions) {
      const price = selectedResource.resource.price;
      if (price == null) {
        continue;
      }
      if (selectedResource.item.id) {
        resourceSalePrices.set(selectedResource.item.id, price);
      }
      const group = spec.groups.find((candidate) => candidate.key === selectedResource.resource.groupKey);
      if (group?.usageType === UsageType.Rent && selectedResource.resource.duration) {
        salePrice += (price * selectedResource.amount * (durationSeconds ?? 0)) / selectedResource.resource.duration;
      } else {
        salePrice += price * selectedResource.amount;
      }
    }
  }

  return {
    durationSeconds,
    salePrice,
    baseSalePrice: spec.servicePrice,
    resourceSalePrices,
  };
}

async function createAndVerifyOrder(
  client: TorrowClient,
  serviceId: string,
  expectedServiceType: KnownServiceType,
  body: CreateOrderReq,
  expectedResources: ResourceList,
  expectedFacts: ExpectedOrderFacts,
  timePeriod: { from: Date; to: Date } | undefined,
): Promise<BookViaOrderApiResult> {
  console.log(
    "Создаём заказ:",
    JSON.stringify({
      serviceId,
      profileId: body.profileId,
      timePeriod: body.orderInfo?.timePeriod,
      resources: expectedResources,
    }),
  );
  const response = await client.services.createOrder(serviceId, body);
  const caseId = requireExampleId(response.order ?? {}, "Заказ");
  console.log(`Заказ создан: id=${caseId}, serviceId=${serviceId}.`);

  if (response.serviceId !== serviceId && response.order?.serviceId !== serviceId) {
    throw new Error("Созданный заказ не связан с ожидаемой услугой.");
  }
  const read = await client.cases.get(caseId, { includeChildItemStats: true });
  if (read.serviceId !== serviceId) {
    throw new Error("Прочитанный заказ потерял связь с услугой.");
  }
  const actualResources = read.bookingResourceList ?? [];
  for (const expected of expectedResources) {
    const actual = actualResources.find((item) => item.id === expected.resourceId);
    if (!actual) {
      throw new Error(`В заказе отсутствует выбранный ресурс ${expected.resourceId}.`);
    }
    if (expected.amount != null && actual.amount !== expected.amount) {
      throw new Error(
        `Для ресурса ${expected.resourceId} ожидалось количество ${expected.amount}, получено ${actual.amount}.`,
      );
    }
    const expectedResourcePrice = expected.resourceId
      ? expectedFacts.resourceSalePrices.get(expected.resourceId)
      : undefined;
    if (expectedResourcePrice != null && actual.salePrice !== expectedResourcePrice) {
      throw new Error(
        `Для ресурса ${expected.resourceId} ожидалась цена ${expectedResourcePrice}, получено ${actual.salePrice}.`,
      );
    }
  }
  if (expectedServiceType !== ServiceType.Appeal && (!read.beginDate || !read.endDate)) {
    throw new Error("В заказе услуги со временем отсутствуют beginDate/endDate.");
  }
  if (read.beginDate && read.endDate && expectedFacts.durationSeconds != null) {
    const actualDurationSeconds = (read.endDate.getTime() - read.beginDate.getTime()) / 1000;
    if (actualDurationSeconds !== expectedFacts.durationSeconds) {
      throw new Error(
        `Ожидалась длительность ${expectedFacts.durationSeconds} с, получено ${actualDurationSeconds} с.`,
      );
    }
  }
  if (expectedFacts.baseSalePrice != null) {
    if (
      read.priceInfo?.settings?.[0]?.priceProperties?.salePrice != null &&
      Math.abs(read.priceInfo.settings[0].priceProperties.salePrice - expectedFacts.baseSalePrice) > 0.01
    ) {
      throw new Error(
        `Ожидалась базовая стоимость ${expectedFacts.baseSalePrice}, получено ${read.priceInfo.settings[0].priceProperties.salePrice}.`,
      );
    }
  }
  console.log(`Заказ ${caseId} прочитан и проверен успешно.`);

  // Билет принадлежит участнику-потребителю, а не заказу. Сервер строит personalInfo из участия того, кто
  // читает, поэтому у владельца услуги read.personalInfo.ticketResource пуст и getTicketPaymentUrl(read)
  // всегда undefined. Владелец находит билет у участника Consumer в GET /cases/{id}/caseparticipants.
  const ticket = await client.cases.getConsumerTicket(caseId, { profileId: body.profileId ?? null });

  return {
    caseId,
    beginDate: read.beginDate,
    endDate: read.endDate,
    timePeriod,
    salePrice: read.priceInfo?.settings?.[0]?.priceProperties?.salePrice,
    ...(ticket?.state ? { ticketState: ticket.state } : {}),
    paymentUrlAvailable: Boolean(ticket?.paymentUrl),
  };
}

async function resolveTimePeriod(
  client: TorrowClient,
  created: CreatedDemoService,
  plan: DemoBookingPlan,
  resourceList: ResourceList,
  options?: BookViaOrderApiOptions,
): Promise<{ from: Date; to: Date } | undefined> {
  if (options?.timePeriod) {
    return options.timePeriod;
  }
  const explicit = plan.find(
    (
      choice,
    ): choice is Extract<
      DemoBookingChoice,
      { kind: BookingWizardStepKind.Time; timePeriod: { from: Date; to: Date } }
    > => choice.kind === BookingWizardStepKind.Time && "timePeriod" in choice,
  );
  if (explicit) {
    return explicit.timePeriod;
  }
  const wantsFirstSlot = plan.some(
    (choice) =>
      choice.kind === BookingWizardStepKind.Time && "pick" in choice && choice.pick === DemoBookingTimePick.FirstSlot,
  );
  if (!wantsFirstSlot) {
    return undefined;
  }

  // Rent/AutoRent: desired window из schedule + interval*, не «первый free slot» как единственный источник.
  if (created.spec.serviceType === ServiceType.Rent || created.spec.serviceType === ServiceType.AutoRent) {
    return computeDesiredOrderWindow(created, options);
  }

  const selectedIds: string[] = [];
  for (const item of resourceList) {
    if (item.resourceId) {
      selectedIds.push(item.resourceId);
    }
  }
  const schedule = await client.services.getCheckInSchedule(
    created.serviceId,
    {
      resourceIdList: resourceList.map((item) => ({
        resourceGroupId: item.resourceGroupId!,
        resourceId: item.resourceId,
        amount: item.amount,
      })),
      timePeriod: { from: created.window.scheduleBeginning, to: created.window.scheduleEnding },
      type: CheckInScheduleType.FreeTimeSlots,
      take: 100,
    },
    { signal: options?.signal },
  );
  const slot = getFreeCheckInSlots(schedule)[0];
  if (!slot) {
    throw new Error("Сервер не вернул свободный интервал.");
  }

  return { from: slot.from, to: slot.to };
}

/** Проходит шаги мастера (доступность ресурсов / free slots) и создаёт заказ. */
export async function bookViaOrderApi(
  client: TorrowClient,
  created: CreatedDemoService,
  plan: DemoBookingPlan,
  options?: BookViaOrderApiOptions,
): Promise<BookViaOrderApiResult> {
  const profileId = await resolveDemoProfileId(client);
  const resourceList = resolveResourceList(created, plan);
  const selectedIds: string[] = [];
  let timePeriod: { from: Date; to: Date } | undefined;

  console.log("Проходим шаги мастера заказа и проверяем доступность выбранных данных.");
  for (const step of expandBookingWizardSteps(created.service)) {
    if (step.kind === BookingWizardStepKind.Resource) {
      const groupId = step.resourceGroupId;
      const groupKey = [...created.groupIds].find(([, id]) => id === groupId)?.[0] ?? groupId;
      const available = await client.services.getServiceResources(
        created.serviceId,
        {
          resourceGroupId: groupId,
          resourceIds: selectedIds.length ? selectedIds : undefined,
          timePeriod,
          take: 50,
        },
        { signal: options?.signal },
      );
      const selectedForGroup = resourceList.filter((item) => item.resourceGroupId === groupId);
      for (const item of selectedForGroup) {
        if (!available.some((candidate) => candidate.itemObject?.id === item.resourceId)) {
          throw new Error(`Выбранный ресурс ${item.resourceId} недоступен на шаге ${groupKey}.`);
        }
        if (item.resourceId) {
          selectedIds.push(item.resourceId);
        }
      }
      console.log(`Шаг ресурсов ${groupKey}: доступность подтверждена.`);
    } else if (step.kind === BookingWizardStepKind.Time) {
      timePeriod = await resolveTimePeriod(client, created, plan, resourceList, options);
      console.log("Шаг времени: выбран интервал", JSON.stringify(timePeriod));
    } else {
      const savedPaymentGroups =
        created.service.resourceGroupList?.filter((group) => group.usageType === UsageType.Payment) ?? [];
      for (const group of savedPaymentGroups) {
        const groupId = requireExampleId({ id: group.groupId }, "Группа оплаты");
        const available = await client.services.getServiceResources(
          created.serviceId,
          {
            resourceGroupId: groupId,
            timePeriod,
            take: 50,
          },
          { signal: options?.signal },
        );
        const selectedForGroup = resourceList.filter((item) => item.resourceGroupId === groupId);
        for (const item of selectedForGroup) {
          if (!available.some((candidate) => candidate.itemObject?.id === item.resourceId)) {
            throw new Error(`Способ оплаты ${item.resourceId} недоступен.`);
          }
          if (item.resourceId) {
            selectedIds.push(item.resourceId);
          }
        }
      }
      console.log("Шаг оплаты: способы оплаты доступны.");
    }
  }

  // Appeal / пустой wizard: timePeriod может остаться undefined; resolve если plan просит time без шагов в expand.
  if (!timePeriod && plan.some((c) => c.kind === BookingWizardStepKind.Time)) {
    timePeriod = await resolveTimePeriod(client, created, plan, resourceList, options);
  }

  const orderBody = buildOrderBody(
    profileId,
    resourceList,
    timePeriod,
    created.spec.story,
    resolveConsumerFields(plan),
  );
  const expectedFacts = calculateExpectedOrderFacts(created, resourceList, timePeriod);

  return createAndVerifyOrder(
    client,
    created.serviceId,
    created.spec.serviceType,
    orderBody,
    resourceList,
    expectedFacts,
    timePeriod,
  );
}

/** Заменяет resourceKey в plan (для alternativeSelection). */
export function replaceResourceInPlan(plan: DemoBookingPlan, fromKey: string, toKey: string): DemoBookingPlan {
  return plan.map((choice) => {
    if (
      (choice.kind === BookingWizardStepKind.Resource || choice.kind === BookingWizardStepKind.Payment) &&
      choice.resourceKey === fromKey
    ) {
      return { ...choice, resourceKey: toKey };
    }

    return choice;
  });
}

async function deleteQuietly(label: string, action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
  } catch (error) {
    console.error(`cleanup ${label}:`, error);
  }
}

/**
 * Собирает CreateOrderReq для plan (без create). Нужен для overlap-verify:
 * повторный проход availability после занятого слота падает иначе, чем createOrder conflict.
 */
export async function buildOrderReqFromPlan(
  client: TorrowClient,
  created: CreatedDemoService,
  plan: DemoBookingPlan,
  options?: BookViaOrderApiOptions,
): Promise<CreateOrderReq> {
  const profileId = await resolveDemoProfileId(client);
  const resourceList = resolveResourceList(created, plan);
  const timePeriod = await resolveTimePeriod(client, created, plan, resourceList, options);

  return buildOrderBody(profileId, resourceList, timePeriod, created.spec.story, resolveConsumerFields(plan));
}

/** Повтор того же plan должен дать conflict (overlap) на createOrder. */
export async function expectOverlapRejected(
  client: TorrowClient,
  created: CreatedDemoService,
  plan: DemoBookingPlan,
  options?: BookViaOrderApiOptions,
): Promise<void> {
  console.log("Проверяем, что конфликтующий заказ отклоняется.");
  const body = await buildOrderReqFromPlan(client, created, plan, options);
  let unexpectedOrderId: string | undefined;
  try {
    const unexpected = await client.services.createOrder(created.serviceId, body, { signal: options?.signal });
    unexpectedOrderId = unexpected.order?.id ?? undefined;
  } catch (error) {
    if (isServiceOrderConflictError(error)) {
      console.log("Конфликт подтверждён.");

      return;
    }
    throw error;
  }
  if (unexpectedOrderId) {
    await deleteQuietly(`cancel unexpected order ${unexpectedOrderId}`, () =>
      client.cases.cancelCase(unexpectedOrderId!, {
        userMessage: "Очистка неожиданно созданного пересекающегося заказа",
      }),
    );
    await deleteQuietly(`unexpected order ${unexpectedOrderId}`, () => client.cases.delete(unexpectedOrderId!));
  }
  throw new Error("Пересекающийся заказ неожиданно создан.");
}

async function getGuaranteedQuantity(
  client: TorrowClient,
  serviceId: string,
  resourceGroupId: string,
  resourceId: string,
  timePeriod: { from: Date; to: Date } | undefined,
): Promise<{ quantity: number; capacity?: number }> {
  const detailed = await client.services.getServiceResourcesWithDetalization(serviceId, {
    resourceGroupId,
    timePeriod,
    take: 50,
  });
  const guaranteed = detailed.guaranteedResourcesQuantity?.[resourceId];
  if (guaranteed?.quantity == null) {
    throw new Error(`Сервер не вернул гарантированный остаток ресурса ${resourceId}.`);
  }

  return { quantity: guaranteed.quantity, capacity: guaranteed.capacity ?? undefined };
}

function resourceById(
  created: CreatedDemoService,
  resourceId: string | null | undefined,
): { resource: DemoServiceResource; item: { id?: string | null } } | undefined {
  if (resourceId == null) {
    return undefined;
  }

  return [...created.resources.values()].find((candidate) => candidate.item.id === resourceId);
}

/**
 * Выставляет `service.orderQuote` и обновляет `created.service`.
 * Cancel/delete заказов и expectOverlapRejected — в entrypoint.
 */
export async function setServiceOrderQuote(
  client: TorrowClient,
  created: CreatedDemoService,
  orderQuote: number,
): Promise<void> {
  const profileId = await resolveDemoProfileId(client);
  const service = await client.services.get(created.serviceId);
  await client.services.update(
    { ...service, orderQuote },
    { profileId, versionToCheck: service.meta?.version ?? undefined },
  );
  created.service = await client.services.get(created.serviceId, { includeChildItemStats: true });
}

export type SaleQuantitySnapshot = Map<string, { quantity: number; capacity?: number; resourceGroupId: string }>;

/** Текущий гарантированный остаток Sale-ресурсов из plan (без побочных эффектов). */
export async function snapshotSaleQuantities(
  client: TorrowClient,
  created: CreatedDemoService,
  plan: DemoBookingPlan,
  options?: BookViaOrderApiOptions,
): Promise<SaleQuantitySnapshot> {
  const resourceList = resolveResourceList(created, plan);
  const timePeriod = await resolveTimePeriod(client, created, plan, resourceList, options);
  const result: SaleQuantitySnapshot = new Map();
  for (const item of resourceList) {
    const entry = resourceById(created, item.resourceId);
    const group = created.spec.groups.find((candidate) => candidate.key === entry?.resource.groupKey);
    if (group?.usageType !== UsageType.Sale || !item.resourceId || !item.resourceGroupId) {
      continue;
    }
    const q = await getGuaranteedQuantity(client, created.serviceId, item.resourceGroupId, item.resourceId, timePeriod);
    result.set(item.resourceId, { ...q, resourceGroupId: item.resourceGroupId });
  }

  return result;
}

/**
 * Ожидаемый снимок после заказа по plan.
 * У Sale `guaranteedResourcesQuantity` отражает остаток группы: с каждой позиции группы
 * в снимке вычитается сумма `amount` выбранных ресурсов этой группы.
 * Сверка с фактическим снимком — через `expectSaleQuantitySnapshotsEqual`.
 */
export function saleQuantitiesAfterPlan(
  before: SaleQuantitySnapshot,
  created: CreatedDemoService,
  plan: DemoBookingPlan,
): SaleQuantitySnapshot {
  const resourceList = resolveResourceList(created, plan);
  const dropByGroup = new Map<string, number>();
  for (const item of resourceList) {
    if (!item.resourceId || !item.resourceGroupId || !before.has(item.resourceId)) {
      continue;
    }
    dropByGroup.set(item.resourceGroupId, (dropByGroup.get(item.resourceGroupId) ?? 0) + (item.amount ?? 1));
  }

  const next: SaleQuantitySnapshot = new Map();
  for (const [resourceId, snap] of before) {
    const drop = dropByGroup.get(snap.resourceGroupId) ?? 0;
    next.set(resourceId, { ...snap, quantity: snap.quantity - drop });
  }

  return next;
}

/** Сверяет два снимка остатков Sale. */
export function expectSaleQuantitySnapshotsEqual(actual: SaleQuantitySnapshot, expected: SaleQuantitySnapshot): void {
  if (actual.size !== expected.size) {
    throw new Error(`Число Sale-ресурсов в снимке: ожидалось ${expected.size}, получено ${actual.size}.`);
  }
  for (const [resourceId, snap] of expected) {
    const current = actual.get(resourceId);
    if (!current) {
      throw new Error(`В текущем снимке нет ресурса ${resourceId}.`);
    }
    if (current.quantity !== snap.quantity) {
      throw new Error(`Остаток ${resourceId}: ожидалось ${snap.quantity}, получено ${current.quantity}.`);
    }
  }
}

/**
 * Ресурс/слот из plan снова доступен.
 * Cancel заказов — в entrypoint до вызова (не здесь).
 */
export async function expectSelectionAvailable(
  client: TorrowClient,
  created: CreatedDemoService,
  plan: DemoBookingPlan,
  options?: BookViaOrderApiOptions,
): Promise<void> {
  const resourceList = resolveResourceList(created, plan);
  const timePeriod = await resolveTimePeriod(client, created, plan, resourceList, options);
  const selectedRentResources = resourceList.filter((item) => {
    const entry = resourceById(created, item.resourceId);

    return (
      created.spec.groups.find((candidate) => candidate.key === entry?.resource.groupKey)?.usageType === UsageType.Rent
    );
  });
  if (selectedRentResources.length) {
    for (const item of selectedRentResources) {
      const available = await client.services.getServiceResources(created.serviceId, {
        resourceGroupId: item.resourceGroupId,
        timePeriod,
        take: 50,
      });
      if (!available.some((candidate) => candidate.itemObject?.id === item.resourceId)) {
        throw new Error(`Ресурс ${item.resourceId} недоступен.`);
      }
    }
  } else if (timePeriod) {
    const schedule = await client.services.getCheckInSchedule(created.serviceId, {
      resourceIdList: resourceList.map((item) => ({
        resourceGroupId: item.resourceGroupId!,
        resourceId: item.resourceId,
        amount: item.amount,
      })),
      timePeriod: { from: created.window.scheduleBeginning, to: created.window.scheduleEnding },
      type: CheckInScheduleType.FreeTimeSlots,
      take: 100,
    });
    const restored = getFreeCheckInSlots(schedule).some(
      (period) => period.from.getTime() <= timePeriod.from.getTime() && period.to.getTime() >= timePeriod.to.getTime(),
    );
    if (!restored) {
      throw new Error("Интервал недоступен в FreeTimeSlots.");
    }
  }
}
