/**
 * Временная услуга с оплатой и набором действий `CaseActionPresets.withPayment` и текстами по умолчанию.
 * Напоминание об оплате через 1 ч, автоотмена неоплаченной брони через 3 ч, текст «заказ будет отменен через 2 часа»
 * согласован со сроками.
 * Тексты — `defaultCaseActionPresetTexts` (каталог и `formatCaseActionDuration`) из `@torrow/sdk-case-action-texts`, языки ru
 * (default) и en, пояс услуги; замена напоминания об оплате с `{duration}` только в Telegram (Max получает тот же
 * текст, Push и Email — из каталога); правка `actions`: автоотмена отменяет и бронь в `Approving`. Создаёт способ оплаты `Cash` и услугу, подключает оплату, независимо читает и
 * сверяет сохранённый список, затем удаляет свои элементы. Сессия — через общий auth helper (env только для auth).
 * @exampleMutates true
 */
import {
  CaseActionPresetKey,
  CaseActionTrigger,
  CaseActionType,
  CaseEventType,
  CaseParticipantState,
  CaseParticipantType,
  DeliveryChannel,
  PaymentProviderType,
  TorrowSdkEffectState,
  TorrowSdkError,
  UsageType,
  UserType,
  findCaseActions,
  type CaseAction,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { CaseActionPresets, ServiceBuilder, type CaseActionPaymentPresetOptions } from "@torrow/sdk-client/builders";
import { defaultCaseActionPresetTexts } from "@torrow/sdk-case-action-texts";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

// Данные элементов — литералы; env используется только общим auth helper.
const runId = Date.now().toString(36);

/** Сроки оплаты по умолчанию, заданные явно: разность 2 ч попадает в текст напоминания как «2 часа». */
const presetOptions: CaseActionPaymentPresetOptions = {
  languages: ["ru", "en"],
  texts: defaultCaseActionPresetTexts,
  payReminderRelativeToCreate: 3_600,
  cancelUnpaidRelativeToCreate: 10_800,
  timeZone: { id: "Asia/Yekaterinburg", label: { ru: "Екб", en: "YEKT" } },

  // Замена только Telegram: Max берёт текст Telegram (правило Max), `{duration}` подставляется как в каталоге.
  overrides: {
    ru: {
      [CaseActionPresetKey.CustomerPaymentReminder]: {
        telegram: "SDK: оплатите заказ, иначе через {duration} он будет отменен.",
      },
    },
  },

  // Правка автоотмены объектом: кроме неоплаченной брони (Booking) отменяется и неподтверждённая (Approving).
  actions: {
    [CaseActionPresetKey.CustomerUnpaidOrderCanceled]: {
      participantStates: [CaseParticipantState.Booking, CaseParticipantState.Approving],
    },
  },
};

/**
 * Услуга с оплатой: имя и контакт клиента — как требует редактор приложения (SDK требует контакт только при CRM);
 * при оплате на обязательный email уходит чек.
 */
const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: `SDK case actions: набор с оплатой (${runId})`,
  needApproval: false,
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

/** Каналы сообщений действия в порядке записи. */
function channelsOf(action: CaseAction | undefined): (DeliveryChannel | undefined)[] {
  return (
    action?.notificationProperties?.deliveryChannelMessageList?.map((message) => message.deliveryChannelList?.[0]) ?? []
  );
}

/** Все тексты действия на одном языке. */
function textsOf(action: CaseAction, language: string): string[] {
  return (action.notificationProperties?.deliveryChannelMessageList ?? []).flatMap((message) =>
    (message.multiLanguageMessage?.languageMessageList ?? [])
      .filter((variant) => variant.languageList?.[0] === language)
      .map((variant) => variant.text ?? ""),
  );
}

/** Текст действия на канале и языке. */
function textOf(action: CaseAction, channel: DeliveryChannel, language: string): string {
  const message = action.notificationProperties?.deliveryChannelMessageList?.find(
    (candidate) => candidate.deliveryChannelList?.[0] === channel,
  );

  return (
    message?.multiLanguageMessage?.languageMessageList?.find((variant) => variant.languageList?.[0] === language)
      ?.text ?? ""
  );
}

/** Сверяет сохранённый список с составом набора с оплатой. */
function assertPaymentActions(saved: CaseAction[]): void {
  if (saved.length !== 18) {
    throw new Error("Ожидалось 18 сохранённых действий, получено " + saved.length);
  }

  // Фильтр «любой пользователь» читается как UserType.Any (wire UnknownUserType).
  if (saved.some((action) => action.caseParticipantFilter.userType !== UserType.Any)) {
    throw new Error("userType сохранённых действий должен читаться как UserType.Any");
  }

  // Создание заказа клиенту приходит и в Booking: заказ с оплатой создаётся неоплаченным.
  const [customerCreated] = findCaseActions(saved, {
    operation: CaseEventType.CheckIn,
    recipient: CaseParticipantType.Consumer,
  });
  if (!customerCreated?.caseParticipantFilter.caseParticipantStateList?.includes(CaseParticipantState.Booking)) {
    throw new Error("Уведомление о создании клиенту должно учитывать Booking");
  }

  // Напоминание об оплате через 1 ч: текст согласован с автоотменой через 3 ч.
  const [payReminder] = findCaseActions(saved, {
    type: CaseActionType.Reminder,
    trigger: CaseActionTrigger.relativeToCreate(3_600),
  });
  if (!payReminder) {
    throw new Error("Нет напоминания об оплате через 1 ч после создания");
  }
  if (!textsOf(payReminder, "ru").some((text) => text.includes("будет отменен через 2 часа"))) {
    throw new Error("Текст напоминания об оплате должен говорить «через 2 часа»");
  }

  // Замена Telegram: Telegram и Max (правило Max) — новый текст с длительностью; Push и Email — из каталога.
  const replaced = "SDK: оплатите заказ, иначе через 2 часа он будет отменен.";
  if (
    payReminder.rid !== CaseActionPresets.ridOf(CaseActionPresetKey.CustomerPaymentReminder) ||
    !textOf(payReminder, DeliveryChannel.Telegram, "ru").includes(replaced) ||
    !textOf(payReminder, DeliveryChannel.Max, "ru").includes(replaced) ||
    textOf(payReminder, DeliveryChannel.Push, "ru").includes("SDK:") ||
    !textOf(payReminder, DeliveryChannel.Email, "ru").includes("будет отменен через 2 часа")
  ) {
    throw new Error("Замена Telegram должна попасть в Telegram и Max, Push и Email — остаться из каталога");
  }
  if (!textsOf(payReminder, "en").some((text) => text.includes("cancelled after 2 hours"))) {
    throw new Error("Английский текст напоминания должен говорить «after 2 hours»");
  }

  // Автоотмена через 3 ч — только заказчику в Booking и (по правке) Approving; находится по ключу.
  const [autoCancel] = findCaseActions(saved, CaseActionPresetKey.CustomerUnpaidOrderCanceled);
  const filter = autoCancel?.caseParticipantFilter;
  if (
    autoCancel?.type !== CaseActionType.CancelUnconfirmed ||
    autoCancel.trigger.relativeTime !== 10_800 ||
    JSON.stringify(filter?.caseParticipantTypeList) !== JSON.stringify([CaseParticipantType.Consumer]) ||
    JSON.stringify(filter?.caseParticipantStateList) !==
      JSON.stringify([CaseParticipantState.Booking, CaseParticipantState.Approving])
  ) {
    throw new Error("Автоотмена должна срабатывать через 3 ч только для заказчика в Booking и Approving");
  }

  // Max везде, где Telegram; SMS не добавляется.
  for (const action of saved) {
    const channels = channelsOf(action);
    if (channels.includes(DeliveryChannel.Telegram) !== channels.includes(DeliveryChannel.Max)) {
      throw new Error("Max должен быть в каждом действии с Telegram");
    }
    if (channels.includes(DeliveryChannel.Sms)) {
      throw new Error("SMS в наборе с оплатой не используется");
    }
  }
}

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/case-actions-payment-preset" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль — владельца временных элементов.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временных элементов");
  }
  console.log("Выбрать профиль: OK");

  let paymentMethodId: string | undefined;
  let serviceId: string | undefined;
  let primary: unknown;
  try {
    // Создать способ оплаты наличными: его подключает группа оплаты услуги.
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

    // Создать услугу с набором действий с оплатой; SDK сам действия не подставляет — набор передаётся явно.
    const built = ServiceBuilder.create(serviceDraft)
      .withCaseActions(CaseActionPresets.withPayment(presetOptions))
      .build();
    const service = await client.services.create(built.body, { profileId });
    if (!service.id) {
      throw new Error("Create не вернул ID услуги");
    }
    serviceId = service.id;
    console.log("Создать услугу с набором withPayment:", JSON.stringify({ serviceId }));

    // Подключить оплату: группа и шаг оплаты.
    const connected = await client.services.setPaymentResources(serviceId, [paymentMethodId]);
    if (!connected.paymentGroupId) {
      throw new Error("Подключение оплаты должно записать группу оплаты");
    }
    console.log("Подключить оплату: OK");

    // Независимо прочитать услугу: проверяется то, что сохранил сервер, а не ответ create.
    const read = await client.services.get(serviceId);
    if (!(read.resourceGroupList ?? []).some((group) => group.usageType === UsageType.Payment)) {
      throw new Error("У прочитанной услуги нет группы оплаты");
    }
    assertPaymentActions(read.caseActionList ?? []);
    console.log("Проверить сохранённый набор:", JSON.stringify({ actions: read.caseActionList?.length }));
  } catch (cause) {
    primary = cause;
  }

  // Очистка: сначала услуга (она ссылается на способ оплаты), затем способ оплаты. Её действия иначе слали бы
  // реальные уведомления. Ошибка очистки не скрывает первичную ошибку сценария.
  const cleanupErrors: string[] = [];
  if (serviceId) {
    try {
      await client.services.delete(serviceId);
    } catch {
      cleanupErrors.push(`service ${serviceId}`);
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
  console.log("Удалить услугу и способ оплаты: OK");
  console.log("case-actions-payment-preset: все шаги выполнены, временные элементы удалены — OK");
}

void main().catch((cause: unknown) => {
  console.error("case-actions-payment-preset: выполнение остановлено — FAILED");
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
