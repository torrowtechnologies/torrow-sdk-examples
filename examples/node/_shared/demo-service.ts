import {
  BookingWizardStepKind,
  expandBookingWizardSteps,
  getServiceType,
  getTimeStepUiMode,
  SessionPrecisionType,
  UsageConditionType,
  UsageType,
  type InformationFieldValue,
  type BookingProperties,
  type CaseAction,
  type ResourceItem,
  type ResourceItemForCreateOrUpdate,
  type ServiceItem,
  type InformationFieldRequirements,
  type ServiceItemForCreateOrUpdate,
  type TimeStepUiMode,
  type TorrowClient,
} from "@torrow/sdk-client";
import {
  ResourceBuilder,
  ServiceBuilder,
  type KnownServiceType,
  type ServiceBuildResult,
  type ServiceResourceStepUsageType,
} from "@torrow/sdk-client/builders";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "./service-client-fields.js";

export { BookingWizardStepKind };

type DemoUsageType = NonNullable<ResourceItemForCreateOrUpdate["usageType"]>;

/** Выбор слота в DemoBookingPlan (локальный контракт примеров). */
export enum DemoBookingTimePick {
  FirstSlot = "firstSlot",
}

/** Группа ресурсов в spec услуги. */
export interface DemoServiceGroup {
  key: string;
  name: string;
  usageType: DemoUsageType;
  minResources?: number;
  maxResources?: number;
  maxTotalAmount?: number;
  /**
   * Поздняя привязка ресурса (`ResourceGroup.bookingProperties`): ресурс заказу можно назначить позже, а в мастере
   * записи группа допускает ответ «любой ресурс».
   */
  bookingProperties?: BookingProperties;
}

/** Ресурс в spec (без selectAmount — количество только в DemoBookingPlan). */
export interface DemoServiceResource {
  key: string;
  groupKey: string;
  name: string;
  duration?: number;
  price?: number;
  totalAmount?: number;
  requiresResourceKey?: string;
  paymentProperties?: ResourceItemForCreateOrUpdate["paymentProperties"];
}

/** Структура экранов услуги → ServiceBuilder (не выбор пользователя). */
export type DemoServiceWizardStep =
  | {
      kind: BookingWizardStepKind.Resource;
      groupKey: string;
      hiddenStep?: boolean;
      autoChoiceResource?: boolean;
    }
  | { kind: BookingWizardStepKind.Time }
  | { kind: BookingWizardStepKind.Payment };

/** Что создать на сервере. */
export interface DemoServiceSpec {
  id: string;
  story: string;
  serviceName: string;
  serviceType: KnownServiceType;
  sessionPrecisionType?: SessionPrecisionType;
  expectedTimeStepUiMode?: TimeStepUiMode;
  defaultDuration?: number;
  /** Минимальная длина интервала заказа, секунды (`minSessionDuration`): действует, когда время выбирает клиент. */
  minSessionDuration?: number;
  /** Максимальная длина интервала заказа, секунды (`maxSessionDuration`): действует, когда время выбирает клиент. */
  maxSessionDuration?: number;
  orderQuote?: number;
  servicePrice?: number;
  groups: DemoServiceGroup[];
  resources: DemoServiceResource[];
  wizardSteps: DemoServiceWizardStep[];
  /**
   * Сведения участника при записи; по умолчанию — {@link EXAMPLE_CLIENT_FIELD_REQUIREMENTS} (обязательные имя и email).
   * Телефон или email обязательны только у услуги с системой лояльности; без неё требования могут быть
   * любыми, в том числе пустыми (`{ participateFieldRequirementList: [] }`). SDK требования не добавляет.
   */
  participateFieldRequirements?: InformationFieldRequirements;
  /** Действия услуги (`caseActionList`): записываются через `ServiceBuilder.withCaseActions`. */
  caseActions?: CaseAction[];
}

/** Лента выбора пользователя (общая для order API и booking wizard). */
export type DemoBookingPlan = readonly DemoBookingChoice[];

export type DemoBookingChoice =
  | { kind: BookingWizardStepKind.Resource; groupKey: string; resourceKey: string; amount?: number }
  | { kind: BookingWizardStepKind.Time; pick: DemoBookingTimePick.FirstSlot }
  | { kind: BookingWizardStepKind.Time; timePeriod: { from: Date; to: Date } }
  | { kind: BookingWizardStepKind.Payment; resourceKey: string }
  | { kind: BookingWizardStepKind.Consumer; fields?: InformationFieldValue[] };

export interface CreatedDemoService {
  spec: DemoServiceSpec;
  service: ServiceItem;
  serviceId: string;
  groupIds: Map<string, string>;
  resources: Map<string, { resource: DemoServiceResource; item: ResourceItem }>;
  window: { scheduleBeginning: Date; scheduleEnding: Date };
}

export function requireExampleId(value: { id?: string | null }, label: string): string {
  if (!value.id) {
    throw new Error(`${label}: сервер не вернул id.`);
  }

  return value.id;
}

/** Первый профиль кабинета; spec/plan без profileId — resolve только в runtime. */
export async function resolveDemoProfileId(client: TorrowClient): Promise<string> {
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один профиль пользователя в личном кабинете.");
  }

  return profileId;
}

function isOrdinaryResourceGroup(
  group: DemoServiceGroup,
): group is DemoServiceGroup & { usageType: ServiceResourceStepUsageType } {
  return (
    group.usageType === UsageType.Specification ||
    group.usageType === UsageType.Rent ||
    group.usageType === UsageType.Sale
  );
}

function buildScheduleWindow(spec: DemoServiceSpec): { scheduleBeginning: Date; scheduleEnding: Date } {
  const scheduleBeginning = new Date();
  scheduleBeginning.setUTCDate(scheduleBeginning.getUTCDate() + 1);
  if (spec.sessionPrecisionType === SessionPrecisionType.Date) {
    scheduleBeginning.setUTCHours(0, 0, 0, 0);
    const scheduleEnding = new Date(scheduleBeginning);
    scheduleEnding.setUTCDate(scheduleEnding.getUTCDate() + 30);

    return { scheduleBeginning, scheduleEnding };
  }

  scheduleBeginning.setUTCHours(9, 0, 0, 0);
  const scheduleEnding = new Date(scheduleBeginning);
  scheduleEnding.setUTCHours(18, 0, 0, 0);

  return { scheduleBeginning, scheduleEnding };
}

/**
 * Желаемый интервал заказа для Rent/AutoRent (не часть CreatedDemoService.window).
 * Date → +intervalDays от начала окна+1д; DateTime → +1ч от начала + intervalMinutes.
 */
export function computeDesiredOrderWindow(
  created: CreatedDemoService,
  options?: { intervalMinutes?: number; intervalDays?: number },
): { from: Date; to: Date } {
  const { scheduleBeginning } = created.window;
  if (created.spec.sessionPrecisionType === SessionPrecisionType.Date) {
    const from = new Date(scheduleBeginning);
    from.setUTCDate(from.getUTCDate() + 1);
    const to = new Date(from);
    to.setUTCDate(to.getUTCDate() + (options?.intervalDays ?? 1));

    return { from, to };
  }

  const from = new Date(scheduleBeginning.getTime() + 60 * 60 * 1000);
  const to = new Date(from.getTime() + (options?.intervalMinutes ?? 60) * 60 * 1000);

  return { from, to };
}

function buildServiceBody(
  spec: DemoServiceSpec,
  uniqueName: string,
  window: { scheduleBeginning: Date; scheduleEnding: Date },
  paymentResourceIds: ReadonlyMap<string, string[]>,
  loyaltySystemIds: readonly string[],
): ServiceBuildResult {
  const hasTime = spec.wizardSteps.some((step) => step.kind === BookingWizardStepKind.Time);
  const body: ServiceItemForCreateOrUpdate = {
    name: uniqueName,
    description: spec.story,
    orderQuote: spec.orderQuote,
    priceInfo:
      spec.servicePrice == null
        ? undefined
        : { settings: [{ priceProperties: { currencyCode: "RUB", salePrice: spec.servicePrice } }] },
    schedule: hasTime
      ? {
          scheduleRanges: [
            {
              name: "Рабочий день примера",
              beginning: window.scheduleBeginning,
              ending: window.scheduleEnding,
            },
          ],
        }
      : undefined,

    // Имя и контакт клиента; у услуги с CRM без обязательного контакта ServiceBuilder.build() отказывает.
    participateFieldRequirements: spec.participateFieldRequirements ?? EXAMPLE_CLIENT_FIELD_REQUIREMENTS,

    // Системы лояльности (CRM) услуги: без них мастер записи не ищет и не принимает карту клиента.
    loyaltyTransactionPropertiesList: loyaltySystemIds.length
      ? loyaltySystemIds.map((loyaltySystemId) => ({ loyaltySystemId }))
      : undefined,
  };
  const builder = ServiceBuilder.create(body).withType(spec.serviceType, {
    defaultDuration: spec.defaultDuration,
    sessionPrecisionType: spec.sessionPrecisionType,
    minSessionDuration: spec.minSessionDuration,
    maxSessionDuration: spec.maxSessionDuration,
  });

  for (const step of spec.wizardSteps) {
    if (step.kind === BookingWizardStepKind.Time) {
      builder.addTimeStep();
      continue;
    }
    if (step.kind === BookingWizardStepKind.Payment) {
      // Шаг оплаты добавляет addPayment вместе с группой оплаты (ниже).
      continue;
    }
    const group = spec.groups.find((candidate) => candidate.key === step.groupKey);
    if (!group || !isOrdinaryResourceGroup(group)) {
      throw new Error(`Обычная ресурсная группа не найдена: ${step.groupKey}.`);
    }
    builder.addResourceStep({
      key: group.key,
      groupName: group.name,
      usageType: group.usageType,
      minResources: group.minResources,
      maxResources: group.maxResources,
      maxTotalAmount: group.maxTotalAmount,
      ...(group.bookingProperties != null ? { bookingProperties: group.bookingProperties } : {}),
      ...(step.hiddenStep != null ? { hiddenStep: step.hiddenStep } : {}),
      ...(step.autoChoiceResource != null ? { autoChoiceResource: step.autoChoiceResource } : {}),
    });
  }

  // Оплата услуги: группа оплаты с уже созданными способами оплаты и шаг оплаты последним.
  for (const group of spec.groups.filter((candidate) => candidate.usageType === UsageType.Payment)) {
    builder.addPayment({
      key: group.key,
      groupName: group.name,
      resourceIds: paymentResourceIds.get(group.key) ?? [],
    });
  }

  if (spec.caseActions) {
    builder.withCaseActions(spec.caseActions);
  }

  return builder.build();
}

/** Ресурс spec — способ оплаты (группа `Payment`): создаётся в профиле до услуги, не как ресурс услуги. */
function isPaymentResource(spec: DemoServiceSpec, resource: DemoServiceResource): boolean {
  return spec.groups.some((group) => group.key === resource.groupKey && group.usageType === UsageType.Payment);
}

/** Проверки после materialize (тип, precision, price, wizardSteps). */
export function assertCreatedDemoService(created: CreatedDemoService): void {
  const { service, spec, groupIds } = created;
  if (getServiceType(service) !== spec.serviceType) {
    throw new Error("Сервер вернул неожиданный тип услуги.");
  }
  const expectedPrecision = spec.sessionPrecisionType ?? SessionPrecisionType.DateTime;
  if (service.sessionDurationProperties?.sessionPrecisionType !== expectedPrecision) {
    throw new Error(
      `Ожидалась точность времени ${expectedPrecision}, получена ${service.sessionDurationProperties?.sessionPrecisionType}.`,
    );
  }
  if (spec.servicePrice != null && service.priceInfo?.settings?.[0]?.priceProperties?.salePrice !== spec.servicePrice) {
    throw new Error("Сервер изменил базовую стоимость услуги.");
  }
  for (const [key, groupId] of groupIds) {
    if (!service.resourceGroupList?.some((group) => group.groupId === groupId)) {
      throw new Error(`Услуга не сохранила группу ${key}.`);
    }
  }

  // Группа оплаты хранит ровно способы оплаты, созданные до услуги.
  for (const group of spec.groups.filter((candidate) => candidate.usageType === UsageType.Payment)) {
    const expectedIds = spec.resources
      .filter((resource) => resource.groupKey === group.key)
      .map((resource) => created.resources.get(resource.key)?.item.id);
    const savedIds = service.resourceGroupList?.find(
      (saved) => saved.groupId === groupIds.get(group.key),
    )?.resourceIdList;
    if (JSON.stringify(savedIds ?? []) !== JSON.stringify(expectedIds)) {
      throw new Error(`Группа оплаты ${group.key} сохранила неожиданные способы оплаты.`);
    }
  }
  const actualKinds = expandBookingWizardSteps(service).map((step) => step.kind);
  const expectedKinds = spec.wizardSteps.map((step) => step.kind);
  if (actualKinds.join(",") !== expectedKinds.join(",")) {
    throw new Error("Сервер изменил порядок шагов услуги.");
  }
  if (spec.expectedTimeStepUiMode) {
    const actualTimeStepUiMode = getTimeStepUiMode(service.sessionDurationProperties);
    if (actualTimeStepUiMode !== spec.expectedTimeStepUiMode) {
      throw new Error(`Ожидался режим шага времени ${spec.expectedTimeStepUiMode}, получен ${actualTimeStepUiMode}.`);
    }
  }
}

export async function createDemoService(
  client: TorrowClient,
  spec: DemoServiceSpec,
  options?: {
    runId?: string;
    uniqueName?: string;
    /** Уже созданные системы лояльности (CRM), которые услуга подключает; их удаляет сам пример. */
    loyaltySystemIds?: readonly string[];
  },
): Promise<CreatedDemoService> {
  const profileId = await resolveDemoProfileId(client);
  const runId = options?.runId ?? `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const uniqueName = options?.uniqueName ?? `${spec.serviceName} (${runId})`;
  const window = buildScheduleWindow(spec);
  const resources = new Map<string, { resource: DemoServiceResource; item: ResourceItem }>();

  // 1. Способы оплаты — в профиле до услуги: группа оплаты не бывает пустой, а связь с услугой —
  //    только resourceIdList группы (без parentId услуги и attachToService).
  const paymentResourceIds = new Map<string, string[]>();
  let service: ServiceItem | undefined;
  try {
    for (const resource of spec.resources.filter((entry) => isPaymentResource(spec, entry))) {
      const draft: ResourceItemForCreateOrUpdate = {
        name: `${resource.name} (${runId})`,
        usageType: UsageType.Payment,
        paymentProperties: resource.paymentProperties,
      };

      // В лог — только ключ и тип провайдера: настройки провайдера могут содержать секреты.
      console.log(
        "Создаём способ оплаты:",
        JSON.stringify({
          key: resource.key,
          name: draft.name,
          paymentProviderType: resource.paymentProperties?.paymentProviderType,
        }),
      );
      const item = await client.resources.create(draft, { profileId });
      const itemId = requireExampleId(item, `Способ оплаты ${resource.key}`);
      resources.set(resource.key, { resource, item });
      paymentResourceIds.set(resource.groupKey, [...(paymentResourceIds.get(resource.groupKey) ?? []), itemId]);
      console.log(`Способ оплаты создан: key=${resource.key}, id=${itemId}.`);
    }

    // 2. Услуга сразу с группой и шагом оплаты (addPayment) — без дозаписи после создания.
    const built = buildServiceBody(spec, uniqueName, window, paymentResourceIds, options?.loyaltySystemIds ?? []);
    console.log(
      "Создаём услугу:",
      JSON.stringify({
        name: uniqueName,
        type: spec.serviceType,
        sessionPrecisionType: spec.sessionPrecisionType ?? SessionPrecisionType.DateTime,
        groups: spec.groups.map((group) => ({ key: group.key, name: group.name, usageType: group.usageType })),
        wizardSteps: spec.wizardSteps,
      }),
    );
    service = await client.services.create(built.body, { profileId });
    const groupIds = new Map<string, string>(Object.entries(built.resourceGroupIds));
    const serviceId = requireExampleId(service, "Услуга");
    console.log(`Услуга создана: id=${serviceId}, name="${uniqueName}".`);

    if (paymentResourceIds.size) {
      await client.services.updateSolutionData(serviceId, { homeItemIds: [profileId] });
      service = await client.services.get(serviceId);
    }

    // 3. Ресурсы услуги (обычные группы) привязываются к услуге через attachToService.
    for (const resource of spec.resources.filter((entry) => !isPaymentResource(spec, entry))) {
      const group = spec.groups.find((candidate) => candidate.key === resource.groupKey);
      const groupId = groupIds.get(resource.groupKey);
      if (!group || !groupId) {
        throw new Error(`Группа ресурса не найдена: ${resource.groupKey}.`);
      }
      const requiredResourceId = resource.requiresResourceKey
        ? requireExampleId(resources.get(resource.requiresResourceKey)?.item ?? {}, resource.requiresResourceKey)
        : undefined;

      // runId (явный или сгенерированный) суффиксирует имена, чтобы параллельные прогоны не конфликтовали.
      const draft: ResourceItemForCreateOrUpdate = {
        name: `${resource.name} (${runId})`,
        usageType: group.usageType,
        duration: resource.duration,
        priceInfo:
          resource.price == null
            ? undefined
            : { settings: [{ priceProperties: { currencyCode: "RUB", salePrice: resource.price } }] },
        amountProperties:
          resource.totalAmount == null
            ? undefined
            : {
                measure: 0,
                totalAmount: resource.totalAmount,
                firstValue: 1,
                plusStep: 1,
                minusStep: 1,
                digitsInMeasure: 0,
                inventoryDate: new Date(),
              },
      };
      const resourceBuilder = ResourceBuilder.create(draft);
      if (requiredResourceId) {
        resourceBuilder.setUsageCondition(UsageConditionType.Additional, [requiredResourceId]);
      }
      console.log(
        "Создаём ресурс:",
        JSON.stringify({
          key: resource.key,
          name: draft.name,
          groupKey: resource.groupKey,
          groupId,
          usageType: group.usageType,
          requiredResourceId,
        }),
      );
      const item = await client.resources.create(resourceBuilder.attachToService(service, groupId).build().body, {
        profileId,
        parentId: serviceId,
      });
      requireExampleId(item, `Ресурс ${resource.key}`);
      resources.set(resource.key, { resource, item });
      console.log(`Ресурс создан: key=${resource.key}, id=${item.id}, groupId=${groupId}.`);
    }

    service = await client.services.get(serviceId, { includeChildItemStats: true });
    console.log(`Все ресурсы (${resources.size}) созданы для услуги ${serviceId}.`);

    const created: CreatedDemoService = {
      spec,
      service,
      serviceId,
      groupIds,
      resources,
      window,
    };
    assertCreatedDemoService(created);

    return created;
  } catch (error) {
    // Частично созданная услуга: убрать всё подтверждённо созданное, не скрывая первичную ошибку.
    await deleteDemoService(client, {
      spec,
      service: service ?? {},
      serviceId: service?.id ?? "",
      groupIds: new Map(),
      resources,
      window,
    });
    throw error;
  }
}

async function deleteQuietly(label: string, action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
  } catch (error) {
    console.error(`cleanup ${label}:`, error);
  }
}

/**
 * Удаляет временные сущности demo-услуги.
 * Case — из `options.caseIds` (заказы появляются после book); Resource/Service — из `created`.
 * Порядок: Case (cancel→delete) → ресурсы услуги → Service → способы оплаты (созданы в профиле, не дочерние
 * элементы услуги, поэтому удаляются отдельно после услуги, которая на них ссылается).
 * Id без throw: битый/пустой id → log + skip (finally entrypoint не должен падать на сборке списка).
 */
export async function deleteDemoService(
  client: TorrowClient,
  created: CreatedDemoService,
  options?: {
    caseIds?: readonly string[];
    alreadyCancelledCaseIds?: ReadonlySet<string>;
  },
): Promise<void> {
  const cases = [...(options?.caseIds ?? [])].filter((id): id is string => Boolean(id));
  const isPayment = (entry: { resource: DemoServiceResource }): boolean =>
    isPaymentResource(created.spec, entry.resource);
  const resourceIds = [...created.resources.values()]
    .filter((entry) => !isPayment(entry))
    .map((entry) => entry.item.id)
    .filter((id): id is string => Boolean(id));
  const paymentResourceIds = [...created.resources.values()]
    .filter(isPayment)
    .map((entry) => entry.item.id)
    .filter((id): id is string => Boolean(id));
  const serviceIds = created.serviceId ? [created.serviceId] : [];

  for (const caseId of [...cases].reverse()) {
    if (!options?.alreadyCancelledCaseIds?.has(caseId)) {
      await deleteQuietly(`cancel case ${caseId}`, () =>
        client.cases.cancelCase(caseId, { userMessage: "Очистка временного SDK-примера" }),
      );
    }
    await deleteQuietly(`case ${caseId}`, () => client.cases.delete(caseId));
  }
  for (const resourceId of [...resourceIds].reverse()) {
    await deleteQuietly(`resource ${resourceId}`, () => client.resources.delete(resourceId));
  }
  for (const serviceId of [...serviceIds].reverse()) {
    await deleteQuietly(`service ${serviceId}`, () => client.services.delete(serviceId));
  }
  for (const resourceId of [...paymentResourceIds].reverse()) {
    await deleteQuietly(`payment resource ${resourceId}`, () => client.resources.delete(resourceId));
  }
}
