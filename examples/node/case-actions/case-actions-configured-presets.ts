/**
 * Наборы действий с общими настройками приложения: `CaseActionPresets.configure` один раз задаёт тексты, языки
 * ru (default) и en, пояс услуги, замены фраз бренда и правки действий; вызовы передают только отличия.
 * Создаёт две временные услуги: обычную (`presets.base()`) и с оплатой (`presets.withPayment(...)` — в вызове замена
 * одной фразы и возврат действия, исключённого в настройках). Независимо читает обе услуги и сверяет, что настройки
 * дошли до обеих, а отличия вызова — только до второй; затем удаляет свои элементы.
 * Сессия — через общий auth helper (env только для auth). Элементы удаляются и при провале проверки; retry нет.
 * @exampleMutates true
 */
import {
  CaseActionPresetKey,
  DeliveryChannel,
  PaymentProviderType,
  TorrowSdkEffectState,
  TorrowSdkError,
  UsageType,
  findCaseActions,
  type CaseAction,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { CaseActionPresets, ServiceBuilder } from "@torrow/sdk-client/builders";
import { defaultCaseActionPresetTexts } from "@torrow/sdk-case-action-texts";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

// Данные элементов — литералы; env используется только общим auth helper.
const runId = Date.now().toString(36);

/** Начало текста напоминания бренда (после него — переменные Liquid). */
const BRAND_REMINDER = "SDK-бренд: ждём вас";

/** Начало Push-текста о новом заказе исполнителю. */
const BRAND_EXECUTOR_CREATED = "SDK-бренд: новый заказ";

/** Начало замены вызова для принятого заказа (только во второй услуге). */
const CALL_APPROVED = "SDK-вызов: заказ";

/**
 * Настройки приложения — один раз. Пояс и языки попадают во все наборы; замены и правки — слой «настроек», поверх
 * которого вызов может положить свой слой.
 */
const presets = CaseActionPresets.configure({
  texts: defaultCaseActionPresetTexts,
  languages: ["ru", "en"],
  timeZone: { id: "Asia/Yekaterinburg", label: { ru: "Екб", en: "YEKT" } },
  overrides: {
    ru: {
      // Строка — один текст во все каналы фразы; объект — только заданные каналы.
      [CaseActionPresetKey.CustomerOrderReminder]: `${BRAND_REMINDER} {caseStartDate}, {casePlace}`,
      [CaseActionPresetKey.ExecutorOrderCreated]: { push: `${BRAND_EXECUTOR_CREATED} {caseName}` },
    },
  },
  actions: {
    // Исполнитель не получает уведомления о смене адреса; отмена клиенту — без письма.
    [CaseActionPresetKey.ExecutorOrderPlaceChanged]: false,
    [CaseActionPresetKey.CustomerOrderCanceled]: {
      channels: [DeliveryChannel.Push, DeliveryChannel.Telegram, DeliveryChannel.Max],
    },
  },
});

/** Обычная услуга: набор по настройкам без отличий. */
const plainDraft: ServiceItemForCreateOrUpdate = {
  name: `SDK case actions: настроенный набор (${runId})`,
  needApproval: false,

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

/**
 * Услуга с оплатой: имя и контакт клиента — как требует редактор приложения (SDK требует контакт только при CRM);
 * при оплате на обязательный email уходит чек.
 */
const paymentDraft: ServiceItemForCreateOrUpdate = {
  name: `SDK case actions: настроенный набор с оплатой (${runId})`,
  needApproval: false,
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

/** Действие набора по ключу (по постоянному `rid` ключа); `undefined` — действия нет. */
function presetAction(actions: CaseAction[], key: CaseActionPresetKey): CaseAction | undefined {
  return findCaseActions(actions, key)[0];
}

/** Тексты действия по каналам на одном языке. */
function textsByChannel(action: CaseAction | undefined, language: string): Map<DeliveryChannel | undefined, string> {
  return new Map(
    (action?.notificationProperties?.deliveryChannelMessageList ?? []).map((message) => [
      message.deliveryChannelList?.[0],
      message.multiLanguageMessage?.languageMessageList?.find((variant) => variant.languageList?.[0] === language)
        ?.text ?? "",
    ]),
  );
}

/** Все тексты всех действий списка. */
function allTexts(actions: CaseAction[]): string[] {
  return actions.flatMap((action) =>
    (action.notificationProperties?.deliveryChannelMessageList ?? []).flatMap(
      (message) => message.multiLanguageMessage?.languageMessageList?.map((variant) => variant.text ?? "") ?? [],
    ),
  );
}

/** Проверяет, что все каналы фразы ключа на языке содержат `prefix`. */
function assertAllChannels(saved: CaseAction[], key: CaseActionPresetKey, language: string, prefix: string): void {
  const texts = [...textsByChannel(presetAction(saved, key), language).values()];
  if (texts.length === 0 || texts.some((text) => !text.includes(prefix))) {
    throw new Error(`${language}.${key}: ожидался текст «${prefix}…» во всех каналах`);
  }
}

/** Проверяет настройки, общие для обеих услуг: пояс, замены бренда, каналы отмены клиенту. */
function assertSettings(saved: CaseAction[], label: string): void {
  if (allTexts(saved).some((text) => !text.includes("Asia/Yekaterinburg"))) {
    throw new Error(`${label}: пояс настроек должен быть в каждом тексте`);
  }
  assertAllChannels(saved, CaseActionPresetKey.CustomerOrderReminder, "ru", BRAND_REMINDER);
  const executorCreated = textsByChannel(presetAction(saved, CaseActionPresetKey.ExecutorOrderCreated), "ru");
  if (
    !executorCreated.get(DeliveryChannel.Push)?.includes(BRAND_EXECUTOR_CREATED) ||
    executorCreated.get(DeliveryChannel.Telegram)?.includes(BRAND_EXECUTOR_CREATED)
  ) {
    throw new Error(`${label}: замена Push исполнителю должна попасть только в Push`);
  }
  const canceledChannels = [
    ...textsByChannel(presetAction(saved, CaseActionPresetKey.CustomerOrderCanceled), "ru").keys(),
  ];
  if (
    JSON.stringify(canceledChannels) !==
    JSON.stringify([DeliveryChannel.Push, DeliveryChannel.Telegram, DeliveryChannel.Max])
  ) {
    throw new Error(`${label}: отмена клиенту должна уходить без Email`);
  }
}

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/case-actions-configured-presets" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль — владельца временных элементов.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временных элементов");
  }
  console.log("Выбрать профиль: OK");

  let plainId: string | undefined;
  let paymentMethodId: string | undefined;
  let paymentServiceId: string | undefined;
  let primary: unknown;
  try {
    // Обычная услуга: набор только из настроек.
    const plain = await client.services.create({ ...plainDraft, caseActionList: presets.base() }, { profileId });
    if (!plain.id) {
      throw new Error("Create не вернул ID обычной услуги");
    }
    plainId = plain.id;
    console.log("Создать обычную услугу:", JSON.stringify({ plainId }));

    // Способ оплаты наличными: его подключает группа оплаты второй услуги.
    const paymentMethod = await client.resources.create(
      {
        name: `SDK payment: Наличные (${runId})`,
        usageType: UsageType.Payment,
        paymentProperties: { paymentProviderType: PaymentProviderType.Cash, waitForConfirmation: false },
      },
      { profileId },
    );
    if (!paymentMethod.id) {
      throw new Error("Create не вернул ID способа оплаты");
    }
    paymentMethodId = paymentMethod.id;
    console.log("Создать способ оплаты Cash: OK");

    // Услуга с оплатой: в вызове — замена одной фразы, возврат исключённого в настройках действия и свой срок
    // автоотмены. Остальное (тексты, языки, пояс, замены и правки бренда) берётся из настроек.
    const built = ServiceBuilder.create(paymentDraft)
      .withCaseActions(
        presets.withPayment({
          cancelUnpaidRelativeToCreate: 7_200,
          overrides: { ru: { [CaseActionPresetKey.CustomerOrderApproved]: `${CALL_APPROVED} {caseName} принят` } },
          actions: { [CaseActionPresetKey.ExecutorOrderPlaceChanged]: true },
        }),
      )
      .build();
    const paymentService = await client.services.create(built.body, { profileId });
    if (!paymentService.id) {
      throw new Error("Create не вернул ID услуги с оплатой");
    }
    paymentServiceId = paymentService.id;
    console.log("Создать услугу с оплатой:", JSON.stringify({ paymentServiceId }));
    const connected = await client.services.setPaymentResources(paymentServiceId, [paymentMethodId]);
    if (!connected.paymentGroupId) {
      throw new Error("Подключение оплаты должно записать группу оплаты");
    }
    console.log("Подключить оплату: OK");

    // Независимо прочитать обе услуги: проверяется то, что сохранил сервер.
    const plainSaved = (await client.services.get(plainId)).caseActionList ?? [];
    const paymentSaved = (await client.services.get(paymentServiceId)).caseActionList ?? [];

    // Обе услуги получили настройки.
    assertSettings(plainSaved, "обычная услуга");
    assertSettings(paymentSaved, "услуга с оплатой");
    console.log("Проверить настройки в обеих услугах: OK");

    // Обычная: 10 действий — без исключённого в настройках; отличий вызова второй услуги нет.
    if (plainSaved.length !== 10 || presetAction(plainSaved, CaseActionPresetKey.ExecutorOrderPlaceChanged)) {
      throw new Error(
        "Обычная услуга: ожидалось 10 действий без ExecutorOrderPlaceChanged, получено " + plainSaved.length,
      );
    }
    if (allTexts(plainSaved).some((text) => text.includes(CALL_APPROVED))) {
      throw new Error("Обычная услуга не должна получить замену вызова второй услуги");
    }

    // С оплатой: 18 действий — исключённое в настройках вернул вызов; замена вызова и срок автоотмены — только здесь.
    if (paymentSaved.length !== 18 || !presetAction(paymentSaved, CaseActionPresetKey.ExecutorOrderPlaceChanged)) {
      throw new Error(
        "Услуга с оплатой: ожидалось 18 действий с ExecutorOrderPlaceChanged, получено " + paymentSaved.length,
      );
    }
    assertAllChannels(paymentSaved, CaseActionPresetKey.CustomerOrderApproved, "ru", CALL_APPROVED);
    if (presetAction(paymentSaved, CaseActionPresetKey.CustomerUnpaidOrderCanceled)?.trigger.relativeTime !== 7_200) {
      throw new Error("Услуга с оплатой: автоотмена должна срабатывать через 2 ч");
    }
    console.log("Проверить отличия вызова только во второй услуге: OK");
  } catch (cause) {
    primary = cause;
  }

  // Очистка: сначала услуги (услуга с оплатой ссылается на способ оплаты), затем способ оплаты. Их действия иначе
  // слали бы реальные уведомления. Ошибка очистки не скрывает первичную ошибку сценария.
  const cleanupErrors: string[] = [];
  for (const [serviceId, label] of [
    [plainId, "service"],
    [paymentServiceId, "payment service"],
  ] as const) {
    if (!serviceId) {
      continue;
    }
    try {
      await client.services.delete(serviceId);
    } catch {
      cleanupErrors.push(`${label} ${serviceId}`);
    }
  }
  if (paymentMethodId) {
    try {
      await client.resources.delete(paymentMethodId);
    } catch {
      cleanupErrors.push(`payment resource ${paymentMethodId}`);
    }
  }
  if (primary) {
    throw primary;
  }
  if (cleanupErrors.length > 0) {
    throw new Error("Не удалось удалить временные элементы: " + cleanupErrors.join(", "));
  }
  console.log("Удалить услуги и способ оплаты: OK");
  console.log("case-actions-configured-presets: все шаги выполнены, временные элементы удалены — OK");
}

void main().catch((cause: unknown) => {
  console.error("case-actions-configured-presets: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());
    console.error(cause.publicMessage ?? "Не удалось выполнить операцию с услугой.");
    if (cause.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error("Исход записи неизвестен: отдельно прочитайте временные элементы перед повтором или удалением.");
    }
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }

  // Автоматического повтора нет: сервер мог применить запись до потери подтверждения.
  process.exitCode = 1;
});
