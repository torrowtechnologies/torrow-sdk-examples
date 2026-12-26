/**
 * Временная услуга с базовым набором действий `CaseActionPresets.base`, поясом услуги и текстами по умолчанию.
 * Тексты — `defaultCaseActionPresetTexts` из `@torrow/sdk-case-action-texts`, языки ru (default) и en; поверх
 * каталога — замены `overrides`: строка на все каналы фразы и замена только Push. Правки действий `actions`: изменение
 * адреса исполнителю исключено, отмена клиенту — без Email.
 * Создаёт услугу, независимо читает и сверяет сохранённый список, затем удаляет услугу.
 * Сессия — через общий auth helper (env только для auth). Услуга удаляется и при провале проверки; retry нет.
 * @exampleMutates true
 */
import {
  CaseActionPresetKey,
  CaseActionText,
  CaseActionTextKind,
  CaseActionTemplateFlag,
  CaseActionTrigger,
  CaseEventType,
  DeliveryChannel,
  findCaseActions,
  TorrowSdkEffectState,
  TorrowSdkError,
  UserType,
  type CaseAction,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { CaseActionPresets, type CaseActionBasePresetOptions } from "@torrow/sdk-client/builders";
import { defaultCaseActionPresetTexts } from "@torrow/sdk-case-action-texts";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

/** Текст замены напоминания: одна строка уходит во все каналы, которые у фразы есть в каталоге. */
const REMINDER_TEXT = "SDK: ждём вас {caseStartDate}, {casePlace}";

/** Текст замены уведомления исполнителю о новом заказе: только Push, остальные каналы — из каталога. */
const EXECUTOR_PUSH_TEXT = "SDK: новый заказ {caseName}";

/**
 * Пояс услуги: пишется в каждую языковую запись (`TIME_ZONE`) с подписью своего языка (`TIME_ZONE_NAME`).
 * Замены заданы только для ru: en-тексты остаются из каталога.
 */
const presetOptions: CaseActionBasePresetOptions = {
  languages: ["ru", "en"],
  texts: defaultCaseActionPresetTexts,
  timeZone: {
    id: "Asia/Yekaterinburg",
    label: {
      ru: "Екб",
      en: "YEKT",
    },
  },
  overrides: {
    ru: {
      [CaseActionPresetKey.CustomerOrderReminder]: REMINDER_TEXT,
      [CaseActionPresetKey.ExecutorOrderCreated]: { push: EXECUTOR_PUSH_TEXT },
    },
  },

  // Правки действий по ключу: исключить действие и сузить каналы (подмножество каналов набора).
  actions: {
    [CaseActionPresetKey.ExecutorOrderPlaceChanged]: false,
    [CaseActionPresetKey.CustomerOrderCanceled]: {
      channels: [DeliveryChannel.Push, DeliveryChannel.Telegram, DeliveryChannel.Max],
    },
  },
};

// Поля услуги — литералы; SDK сам действия не подставляет, поэтому набор передаётся явно.
const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK case actions: базовый набор (temp)",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
  needApproval: false,
  caseActionList: CaseActionPresets.base(presetOptions),
};

/** Проверяет одну языковую запись: стандартная обёртка канала, пояс и подпись своего языка. */
function assertZonedText(text: string | null | undefined, language: string | undefined): void {
  const parsed = CaseActionText.parse(text ?? "");
  if (parsed.kind !== CaseActionTextKind.Standard) {
    throw new Error("Сохранённый текст не разбирается как стандартная обёртка канала");
  }
  const zone = parsed.flags.find((flag) => flag.flag === CaseActionTemplateFlag.TimeZone)?.value;
  const label = parsed.flags.find((flag) => flag.flag === CaseActionTemplateFlag.TimeZoneName)?.value;
  if (zone !== presetOptions.timeZone?.id || label !== presetOptions.timeZone?.label?.[language ?? ""]) {
    throw new Error(`Нет пояса или подписи (${language}) в тексте: ${text}`);
  }
}

/** Тексты действия по каналам на одном языке. */
function textsByChannel(action: CaseAction, language: string): Map<DeliveryChannel | undefined, string> {
  return new Map(
    (action.notificationProperties?.deliveryChannelMessageList ?? []).map((message) => [
      message.deliveryChannelList?.[0],
      message.multiLanguageMessage?.languageMessageList?.find((variant) => variant.languageList?.[0] === language)
        ?.text ?? "",
    ]),
  );
}

/** Сохранённое действие набора по ключу: находится по постоянному `rid` ключа. */
function presetAction(saved: CaseAction[], key: CaseActionPresetKey): CaseAction {
  const [action] = findCaseActions(saved, key);
  if (!action) {
    throw new Error(`Нет сохранённого действия ${key}`);
  }

  return action;
}

/** Каналы сообщений действия в порядке записи. */
function channelsOf(action: CaseAction | undefined): (DeliveryChannel | undefined)[] {
  return (
    action?.notificationProperties?.deliveryChannelMessageList?.map((message) => message.deliveryChannelList?.[0]) ?? []
  );
}

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/case-actions-base-preset" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль — владельца временной услуги.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временной услуги");
  }
  console.log("Выбрать профиль: OK");

  // Создать временную услугу с базовым набором без одного исключённого действия (10 из 11); у каждого — постоянный rid
  // своего ключа.
  const created = await client.services.create(serviceDraft, { profileId });
  if (!created.id) {
    throw new Error("Create не вернул ID услуги");
  }
  const itemId = created.id;
  console.log("Создать временную услугу:", JSON.stringify({ itemId }));

  let deleted = false;

  // Удалить временную услугу и при провале проверки: её действия иначе слали бы реальные уведомления.
  // Создание подтверждено ответом create, поэтому удаляется только свой элемент.
  try {
    // Независимо прочитать услугу: проверяется то, что сохранил сервер, а не ответ create.
    const read = await client.services.get(itemId);
    const saved = read.caseActionList ?? [];
    if (saved.length !== 10) {
      throw new Error("Ожидалось 10 сохранённых действий, получено " + saved.length);
    }

    // Каждое сохранённое действие узнаётся как действие набора: rid сохранён сервером без изменений.
    if (saved.some((action) => CaseActionPresets.keyOf(action) === undefined)) {
      throw new Error("keyOf должен возвращать ключ у каждого действия набора");
    }

    // Фильтр «любой пользователь» читается как UserType.Any (wire UnknownUserType), не сужается до Unregistered.
    if (saved.some((action) => action.caseParticipantFilter.userType !== UserType.Any)) {
      throw new Error("userType сохранённых действий должен читаться как UserType.Any");
    }

    // Состав: по два действия на создание, отмену и изменения времени и информации; на изменение адреса — одно
    // (действие исполнителю исключено); напоминание — Time −26 ч.
    for (const event of [
      CaseEventType.CheckIn,
      CaseEventType.CaseCancel,
      CaseEventType.UpdateCaseTime,
      CaseEventType.UpdateCase,
    ]) {
      if (findCaseActions(saved, { operation: event }).length !== 2) {
        throw new Error(`Ожидалось два действия на событие ${event}`);
      }
    }
    if (
      findCaseActions(saved, { operation: CaseEventType.UpdateCasePlace }).length !== 1 ||
      findCaseActions(saved, CaseActionPresetKey.ExecutorOrderPlaceChanged).length !== 0
    ) {
      throw new Error("Изменение адреса исполнителю должно быть исключено из набора");
    }

    // Отмена клиенту — без Email, остальные каналы в порядке набора.
    const canceledChannels = channelsOf(presetAction(saved, CaseActionPresetKey.CustomerOrderCanceled));
    if (
      JSON.stringify(canceledChannels) !==
      JSON.stringify([DeliveryChannel.Push, DeliveryChannel.Telegram, DeliveryChannel.Max])
    ) {
      throw new Error("Отмена клиенту должна уходить в Push, Telegram и Max без Email");
    }
    console.log("Проверить правки действий: OK");
    const [reminder] = findCaseActions(saved, { trigger: CaseActionTrigger.relativeToStart(-93_600) });
    if (!reminder) {
      throw new Error("Напоминание должно срабатывать за 26 ч до начала заказа");
    }

    // Max везде, где Telegram; SMS не добавляется.
    for (const action of saved) {
      const channels = channelsOf(action);
      if (channels.includes(DeliveryChannel.Telegram) !== channels.includes(DeliveryChannel.Max)) {
        throw new Error("Max должен быть в каждом действии с Telegram");
      }
      if (channels.includes(DeliveryChannel.Sms)) {
        throw new Error("SMS в базовом наборе не используется");
      }
    }

    // Каждая языковая запись: первая — ru и default, в тексте пояс услуги и подпись своего языка.
    for (const action of saved) {
      for (const message of action.notificationProperties?.deliveryChannelMessageList ?? []) {
        const variants = message.multiLanguageMessage?.languageMessageList ?? [];
        if (
          variants[0]?.languageList?.[0] !== "ru" ||
          variants[0]?.default !== true ||
          variants[1]?.default !== false
        ) {
          throw new Error("Первая языковая запись должна быть ru и default");
        }
        for (const variant of variants) {
          assertZonedText(variant.text, variant.languageList?.[0]);
        }
      }
    }

    // Строковая замена напоминания — во всех каналах ru (переменные — Liquid, поэтому проверяется начало текста);
    // en — из каталога.
    const reminderRu = textsByChannel(presetAction(saved, CaseActionPresetKey.CustomerOrderReminder), "ru");
    if (reminderRu.size !== 4 || [...reminderRu.values()].some((text) => !text.includes("SDK: ждём вас"))) {
      throw new Error("Замена напоминания должна попасть во все четыре канала ru");
    }
    const reminderEn = textsByChannel(presetAction(saved, CaseActionPresetKey.CustomerOrderReminder), "en");
    if ([...reminderEn.values()].some((text) => text.includes("SDK:"))) {
      throw new Error("Замена ru не должна менять en-тексты напоминания");
    }

    // Замена только Push у исполнителя: Telegram и Max — из каталога; Email у фразы исполнителя нет и не появился.
    const executorRu = textsByChannel(presetAction(saved, CaseActionPresetKey.ExecutorOrderCreated), "ru");
    if (
      !executorRu.get(DeliveryChannel.Push)?.includes("SDK: новый заказ") ||
      executorRu.get(DeliveryChannel.Telegram)?.includes("SDK:") !== false ||
      executorRu.get(DeliveryChannel.Max)?.includes("SDK:") !== false ||
      executorRu.has(DeliveryChannel.Email)
    ) {
      throw new Error("Замена Push исполнителю должна изменить только Push");
    }
    console.log("Проверить замены текстов: OK");

    console.log(
      "Проверить сохранённый набор:",
      JSON.stringify({ actions: saved.length, reminderChannels: channelsOf(reminder) }),
    );
  } finally {
    // Ошибка удаления только логируется, чтобы не скрыть ошибку проверки.
    try {
      const deletedCount = await client.services.delete(itemId);
      deleted = deletedCount === 1;
      console.log("Удалить временную услугу:", JSON.stringify({ deletedCount }));
    } catch (cleanupError) {
      console.error(`Удалить временную услугу ${itemId}: FAILED`, cleanupError);
    }
  }
  if (!deleted) {
    throw new Error(`Временная услуга ${itemId} не удалена: удалите её вручную`);
  }
  console.log("case-actions-base-preset: все шаги выполнены, временный элемент удалён — OK");
}

void main().catch((cause: unknown) => {
  console.error("case-actions-base-preset: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());
    console.error(cause.publicMessage ?? "Не удалось выполнить операцию с услугой.");
    if (cause.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error("Исход записи неизвестен: отдельно прочитайте временную услугу перед повтором или удалением.");
    }
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }

  // Автоматического повтора/cleanup нет: сервер мог применить запись до потери подтверждения.
  process.exitCode = 1;
});
