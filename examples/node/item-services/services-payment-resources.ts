/**
 * Оплата существующей услуги: требования без обязательного контакта клиента принимаются, затем
 * `services.setPaymentResources` — подключить, заменить, повторить (no-op), отключить.
 * Создаёт два способа оплаты `Cash` в профиле и услугу без оплаты, но сразу с набором действий
 * `CaseActionPresets.withPayment` (напоминание об оплате и автоотмена неоплаченной брони), проверяет каждое состояние
 * чтением и удаляет свои элементы; сессия — через общий auth helper (env только для auth).
 * @exampleMutates true
 */
import {
  CaseActionTrigger,
  CaseActionType,
  findCaseActions,
  InformationFieldRequirementType,
  InformationFieldType,
  PaymentProviderType,
  ServiceCheckInWizardStepType,
  ServiceType,
  SessionPrecisionType,
  TorrowSdkEffectState,
  TorrowSdkError,
  UsageType,
  type ResourceItemForCreateOrUpdate,
  type ServiceItem,
  type InformationFieldRequirements,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { CaseActionPresets, ServiceBuilder } from "@torrow/sdk-client/builders";
import { defaultCaseActionPresetTexts } from "@torrow/sdk-case-action-texts";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS, EXAMPLE_CLIENT_NAME_FIELD_NAME } from "../_shared/service-client-fields.js";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

// Данные элементов — литералы; env используется только общим auth helper.
const runId = Date.now().toString(36);

/** Два способа оплаты без провайдера: оплата наличными и на месте подтверждается вручную. */
const paymentMethodDrafts: ResourceItemForCreateOrUpdate[] = [
  {
    name: `SDK payment: Наличные (${runId})`,
    usageType: UsageType.Payment,
    paymentProperties: { paymentProviderType: PaymentProviderType.Cash, waitForConfirmation: false },
  },
  {
    name: `SDK payment: Оплата на месте (${runId})`,
    usageType: UsageType.Payment,
    paymentProperties: { paymentProviderType: PaymentProviderType.Cash, waitForConfirmation: false },
  },
];

/** Услуга без оплаты, но с соседними шагами: время и выбор кабинета (группа Rent). */
const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: `SDK services-payment-resources (${runId})`,
  description: "Временная услуга примера оплаты",
  bookingDuration: 3600,

  // Имя и email клиента: сервер берёт контакт для чека только из полей участника — чек уйдёт на этот email.
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

/**
 * Требования без обязательного контакта: обязательное имя и лишь необязательный email. Контакт обязателен только у
 * услуги с системой лояльности; у услуги с оплатой email для чека запрашивает мастер записи.
 */
const contactNotRequired: InformationFieldRequirements = {
  participateFieldRequirementList: [
    {
      participationFieldType: InformationFieldType.FullName,
      participationFieldRequirementType: InformationFieldRequirementType.Required,
      name: EXAMPLE_CLIENT_NAME_FIELD_NAME,
    },
    {
      participationFieldType: InformationFieldType.MainEmail,
      participationFieldRequirementType: InformationFieldRequirementType.Optional,
      name: "Email",
    },
  ],
};

/**
 * Действия заказа услуги с оплатой: SDK их сам не подставляет, поэтому набор задаётся явно. Сроки — по умолчанию:
 * напоминание об оплате через 1 ч после создания заказа, автоотмена неоплаченной брони через 3 ч.
 */
const paymentCaseActions = CaseActionPresets.withPayment({
  languages: ["ru", "en"],
  texts: defaultCaseActionPresetTexts,
});

/** Проверяет, что сохранены платёжные действия: напоминание об оплате и автоотмена через 3 ч. */
function assertPaymentCaseActions(service: ServiceItem): void {
  const saved = service.caseActionList ?? [];
  const payReminder = findCaseActions(saved, {
    type: CaseActionType.Reminder,
    trigger: CaseActionTrigger.relativeToCreate(3_600),
  });
  const autoCancel = findCaseActions(saved, {
    type: CaseActionType.CancelUnconfirmed,
    trigger: CaseActionTrigger.relativeToCreate(10_800),
  });
  if (saved.length !== paymentCaseActions.length || payReminder.length !== 1 || autoCancel.length !== 1) {
    throw new Error("У услуги должны сохраниться напоминание об оплате и автоотмена набора withPayment");
  }
}

/** Группы и шаги услуги без группы и шага оплаты — для проверки, что соседи не изменились. */
function withoutPayment(service: ServiceItem): unknown {
  return {
    groups: (service.resourceGroupList ?? []).filter((group) => group.usageType !== UsageType.Payment),
    steps: (service.stepDescriptionList ?? []).filter((step) => step.stepType !== ServiceCheckInWizardStepType.Payment),
  };
}

/** Проверяет прочитанную оплату: группа с ожидаемыми способами и шаг оплаты последним либо их отсутствие. */
function assertPayment(service: ServiceItem, paymentGroupId: string | null, resourceIds: string[]): void {
  const groups = (service.resourceGroupList ?? []).filter((group) => group.usageType === UsageType.Payment);
  const steps = service.stepDescriptionList ?? [];
  const paymentSteps = steps.filter((step) => step.stepType === ServiceCheckInWizardStepType.Payment);
  if (paymentGroupId === null) {
    if (groups.length > 0 || paymentSteps.length > 0) {
      throw new Error("После отключения у услуги осталась группа или шаг оплаты");
    }

    return;
  }
  if (groups.length !== 1 || groups[0]?.groupId !== paymentGroupId) {
    throw new Error("Ожидалась одна группа оплаты с ID из результата setPaymentResources");
  }
  if (JSON.stringify(groups[0].resourceIdList ?? []) !== JSON.stringify(resourceIds)) {
    throw new Error("Группа оплаты хранит неожиданные способы оплаты");
  }
  const lastStep = [...steps].sort((a, b) => (a.stepOrder ?? 0) - (b.stepOrder ?? 0)).at(-1);
  if (paymentSteps.length !== 1 || lastStep?.stepType !== ServiceCheckInWizardStepType.Payment) {
    throw new Error("Ожидался один шаг оплаты последним");
  }
}

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/services-payment-resources" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль: в нём создаются способы оплаты и услуга.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временных элементов");
  }
  console.log("Выбрать профиль: OK");

  const paymentMethodIds: string[] = [];
  let serviceId: string | undefined;
  let primary: unknown;
  try {
    // Создать способы оплаты в профиле до подключения: связь с услугой задаёт только resourceIdList группы оплаты,
    // поэтому parentId услуги и attachToService не нужны.
    for (const draft of paymentMethodDrafts) {
      const created = await client.resources.create(draft, { profileId });
      if (!created.id) {
        throw new Error("Create не вернул ID способа оплаты");
      }
      paymentMethodIds.push(created.id);
    }
    const [cashId, onSiteId] = paymentMethodIds as [string, string];
    console.log("Создать способы оплаты Cash:", JSON.stringify({ count: paymentMethodIds.length }));

    // Создать услугу без оплаты: builder задаёт тип, шаг времени и ресурсный шаг — соседей группы оплаты.
    const built = ServiceBuilder.create(serviceDraft)
      .withType(ServiceType.RegisterOnTime, { sessionPrecisionType: SessionPrecisionType.DateTime })
      .addTimeStep()
      .addResourceStep({
        key: "room",
        groupName: "Кабинет",
        usageType: UsageType.Rent,
        minResources: 1,
        maxResources: 1,
      })
      .withCaseActions(paymentCaseActions)
      .build();
    const service = await client.services.create(built.body, { profileId });
    if (!service.id) {
      throw new Error("Create не вернул ID услуги");
    }
    serviceId = service.id;
    const initial = await client.services.get(serviceId);
    assertPayment(initial, null, []);
    assertPaymentCaseActions(initial);
    const neighbours = JSON.stringify(withoutPayment(initial));
    console.log("Создать услугу без оплаты с набором действий withPayment:", JSON.stringify({ serviceId }));

    // Снять обязательность контакта клиента можно: у услуги нет системы лояльности, а оплата контакта
    // от услуги не требует — email для чека спросит мастер записи.
    const relaxed = await client.services.patch(serviceId, { participateFieldRequirements: contactNotRequired });
    if (!relaxed.changed) {
      throw new Error("Требования без обязательного контакта должны записаться");
    }
    const unchanged = await client.services.get(serviceId);
    const email = unchanged.participateFieldRequirements?.participateFieldRequirementList?.find(
      (entry) => entry.participationFieldType === InformationFieldType.MainEmail,
    );
    if (email?.participationFieldRequirementType !== InformationFieldRequirementType.Optional) {
      throw new Error("Email клиента должен стать необязательным");
    }
    console.log("Снять обязательность контакта клиента:", JSON.stringify({ changed: relaxed.changed }));

    // Подключить первый способ: SDK создаёт группу оплаты и добавляет шаг оплаты последним (у услуги есть шаги).
    // Версия из чтения после записи требований — явный CAS: чужое изменение между ними даст VersionConflict.
    const version = unchanged.meta?.version;
    if (!version) {
      throw new Error("Для явного CAS нужна версия услуги");
    }
    const connected = await client.services.setPaymentResources(serviceId, [cashId], { versionToCheck: version });
    if (!connected.changed || !connected.paymentGroupId) {
      throw new Error("Подключение оплаты должно записать группу оплаты");
    }
    const paymentGroupId = connected.paymentGroupId;

    // ACK не заменяет независимую проверку: читаем услугу заново.
    assertPayment(await client.services.get(serviceId), paymentGroupId, [cashId]);
    console.log("Подключить способ оплаты и проверить чтением:", JSON.stringify({ changed: connected.changed }));

    // Заменить список на оба способа: groupId и имя группы сохраняются, второй шаг оплаты не добавляется.
    const replaced = await client.services.setPaymentResources(serviceId, [cashId, onSiteId]);
    if (!replaced.changed || replaced.paymentGroupId !== paymentGroupId) {
      throw new Error("Замена способов должна сохранить группу оплаты");
    }
    assertPayment(await client.services.get(serviceId), paymentGroupId, [cashId, onSiteId]);
    console.log("Заменить способы оплаты и проверить чтением:", JSON.stringify({ changed: replaced.changed }));

    // Повторить тот же список: состояние совпадает, PUT не выполняется.
    const repeated = await client.services.setPaymentResources(serviceId, [cashId, onSiteId]);
    if (repeated.changed || repeated.paymentGroupId !== paymentGroupId) {
      throw new Error("Повторный вызов с тем же списком должен быть no-op");
    }
    console.log("Повторить тот же список:", JSON.stringify({ changed: repeated.changed }));

    // Отключить оплату пустым списком: группа и шаг оплаты удаляются, соседние группы и шаги остаются как были.
    const disconnected = await client.services.setPaymentResources(serviceId, []);
    if (!disconnected.changed || disconnected.paymentGroupId !== null) {
      throw new Error("Отключение оплаты должно удалить группу оплаты");
    }
    const final = await client.services.get(serviceId);
    assertPayment(final, null, []);
    assertPaymentCaseActions(final);
    if (JSON.stringify(withoutPayment(final)) !== neighbours) {
      throw new Error("Соседние группы или шаги услуги изменились");
    }
    console.log("Отключить оплату и проверить соседей:", JSON.stringify({ changed: disconnected.changed }));
  } catch (cause) {
    primary = cause;
  }

  // Очистка: сначала услуга (она ссылается на способы оплаты), затем способы оплаты. Ошибка очистки не скрывает
  // первичную ошибку сценария.
  const cleanupErrors: string[] = [];
  if (serviceId) {
    try {
      await client.services.delete(serviceId);
    } catch {
      cleanupErrors.push(`service ${serviceId}`);
    }
  }
  for (const resourceId of [...paymentMethodIds].reverse()) {
    try {
      await client.resources.delete(resourceId);
    } catch {
      cleanupErrors.push(`payment resource ${resourceId}`);
    }
  }
  if (primary) {
    throw primary;
  }
  if (cleanupErrors.length > 0) {
    throw new Error("Не удалось удалить временные элементы: " + cleanupErrors.join(", "));
  }
  console.log("Удалить услугу и способы оплаты: OK");
  console.log("services-payment-resources: все шаги выполнены, временные элементы удалены — OK");
}

void main().catch((cause: unknown) => {
  console.error("services-payment-resources: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());
    console.error(cause.publicMessage ?? "Не удалось выполнить операцию с услугой.");

    // Неизвестный исход PUT: SDK не повторяет запись; перед повтором прочитайте услугу.
    if (cause.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error("Исход записи неизвестен: прочитайте услугу перед повтором.");
    }
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }
  process.exitCode = 1;
});
