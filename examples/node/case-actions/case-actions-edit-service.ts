/**
 * Временная услуга: правка отдельных действий уже созданной услуги одним вызовом — текст, срок напоминания, окно
 * доставки, состояния участия, отключение канала. Услуга создаётся с базовым набором, затем
 * `services.editCaseActions` читает её, применяет декларативные правки (`CaseActionEdit`: нужные действия находятся
 * ключом набора `CaseActionPresetKey` и правятся объектом `CaseActionPatch`) и записывает итог с проверкой версии.
 * `rid` правленых действий сохраняется: сервер считает их теми же действиями и не повторяет сработавшие напоминания.
 * Повторный вызов с той же правкой ничего не пишет (`changed: false`). Результат читается независимо, услуга удаляется.
 * Сессия — через общий auth helper (env только для auth). Услуга удаляется и при провале проверки; retry нет.
 * @exampleMutates true
 */
import {
  CaseActionEditKind,
  CaseActionPresetKey,
  CaseActionTrigger,
  CaseMessageVar,
  CaseMessageVariable,
  CaseParticipantState,
  caseMessage,
  DeliveryChannel,
  findCaseActions,
  SECONDS_PER_HOUR,
  TorrowSdkEffectState,
  TorrowSdkError,
  type CaseAction,
  type CaseActionEdit,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { CaseActionPresets, type CaseActionBasePresetOptions } from "@torrow/sdk-client/builders";
import { defaultCaseActionPresetTexts } from "@torrow/sdk-case-action-texts";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

/** Базовый набор: напоминание за 24 ч, каналы Push, Telegram и Email. */
const presetOptions: CaseActionBasePresetOptions = {
  languages: ["ru", "en"],
  texts: defaultCaseActionPresetTexts,
  channels: [DeliveryChannel.Push, DeliveryChannel.Telegram, DeliveryChannel.Email],
  remindRelativeToStart: -24 * SECONDS_PER_HOUR,
};

// Поля услуги — литералы; набор действий передаётся явно.
const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK case actions: правка действий услуги (temp)",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
  needApproval: false,
  caseActionList: CaseActionPresets.base(presetOptions),
};

/** Новый срок напоминания клиенту: за 3 ч до начала вместо 24 ч. */
const reminderOffset = -3 * SECONDS_PER_HOUR;
/** Окно доставки напоминания: с 09:00 до 21:00 по местному времени участника. */
const deliveryWindow = { begin: 9 * SECONDS_PER_HOUR, end: 21 * SECONDS_PER_HOUR };
/** Новый текст уведомления клиенту об отмене; переменная — адрес заказа. */
const canceledTexts = {
  ru: caseMessage`Запись отменена. Адрес был: ${CaseMessageVar.of(CaseMessageVariable.CasePlace)}`,
  en: caseMessage`Your booking is canceled. Address: ${CaseMessageVar.of(CaseMessageVariable.CasePlace)}`,
};
/** Маркер нового текста для проверки после чтения (часть текста без переменных). */
const canceledMarker = "Запись отменена.";
/** Исполнитель получает уведомление о новом заказе только когда участник зарегистрирован. */
const executorStates = [CaseParticipantState.Registered];
/** Каналы уведомления клиенту о переносе времени после правки: Email отключается. */
const timeChangedChannels = [DeliveryChannel.Push, DeliveryChannel.Telegram];

/**
 * Правки списка — данные (`CaseActionEdit`, можно передать через JSON): каждое действие набора находится ключом и
 * правится объектом `CaseActionPatch`; незаданные поля действия сохраняются (например, условия триггера при смене
 * срока), `rid` исходного действия SDK возвращает сам.
 */
const editActions: CaseActionEdit[] = [
  // 1. Текст: новые сообщения во всех текущих каналах действия.
  {
    kind: CaseActionEditKind.Update,
    match: CaseActionPresetKey.CustomerOrderCanceled,
    patch: { texts: canceledTexts },
  },

  // 2. Срок и окно доставки напоминания.
  {
    kind: CaseActionEditKind.Update,
    match: CaseActionPresetKey.CustomerOrderReminder,
    patch: {
      trigger: CaseActionTrigger.relativeToStart(reminderOffset),
      delivery: { beginAcceptableTime: deliveryWindow.begin, endAcceptableTime: deliveryWindow.end },
    },
  },

  // 3. Состояния участия адресата.
  {
    kind: CaseActionEditKind.Update,
    match: CaseActionPresetKey.ExecutorOrderCreated,
    patch: { participantStates: executorStates },
  },

  // 4. Отключить канал Email у уведомления о переносе времени клиенту.
  {
    kind: CaseActionEditKind.Update,
    match: CaseActionPresetKey.CustomerOrderTimeChanged,
    patch: { channels: timeChangedChannels },
  },
];

/** Каналы сообщений действия в порядке записи. */
function channelsOf(action: CaseAction): DeliveryChannel[] {
  return (action.notificationProperties?.deliveryChannelMessageList ?? []).flatMap(
    (message) => message.deliveryChannelList ?? [],
  );
}

/** Единственное действие набора по ключу; иначе ошибка проверки. */
function single(list: readonly CaseAction[], key: CaseActionPresetKey): CaseAction {
  const found = findCaseActions(list, key);
  if (found.length !== 1) {
    throw new Error(`Действие ${key}: ожидалось одно, найдено ${found.length}`);
  }

  return found[0]!;
}

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/case-actions-edit-service" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль — владельца временной услуги.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временной услуги");
  }
  console.log("Выбрать профиль: OK");

  // Создать временную услугу с базовым набором действий.
  const created = await client.services.create(serviceDraft, { profileId });
  if (!created.id) {
    throw new Error("Create не вернул ID услуги");
  }
  const itemId = created.id;
  console.log("Создать временную услугу:", JSON.stringify({ itemId }));

  let deleted = false;

  // Удалить временную услугу и при провале проверки: её действия иначе слали бы реальные уведомления.
  try {
    // Прочитать версию, которую «видело» приложение: правка не применится поверх более поздних изменений.
    const before = await client.services.get(itemId);
    const version = before.meta?.version;
    if (!version) {
      throw new Error("Для явного CAS нужна версия услуги");
    }
    const actionsBefore = before.caseActionList ?? [];
    console.log("Прочитать действия услуги:", JSON.stringify({ actions: actionsBefore.length, version }));

    // Один вызов: GET → правка → проверка новых и изменённых действий → CAS PUT.
    const edited = await client.services.editCaseActions(itemId, editActions, { versionToCheck: version });
    if (!edited.changed) {
      throw new Error("Правка должна была изменить действия услуги");
    }
    console.log("Записать правку с проверкой версии:", JSON.stringify({ changed: edited.changed }));

    // Та же правка ещё раз: итог равен сохранённому списку — записи нет.
    const repeated = await client.services.editCaseActions(itemId, editActions);
    if (repeated.changed) {
      throw new Error("Повторная правка с теми же значениями не должна ничего записывать");
    }
    console.log("Повторить ту же правку:", JSON.stringify({ changed: repeated.changed }));

    // Независимо прочитать результат: состав и rid прежние, правки применились.
    const saved = (await client.services.get(itemId)).caseActionList ?? [];
    if (saved.length !== actionsBefore.length) {
      throw new Error(`Ожидалось ${actionsBefore.length} действий, получено ${saved.length}`);
    }
    for (const action of saved) {
      const key = CaseActionPresets.keyOf(action);
      if (key === undefined || action.rid !== CaseActionPresets.ridOf(key)) {
        throw new Error(`rid действия ${action.rid} изменился после правки`);
      }
    }

    const canceled = single(saved, CaseActionPresetKey.CustomerOrderCanceled);
    const canceledText =
      canceled.notificationProperties?.deliveryChannelMessageList?.[0]?.multiLanguageMessage?.languageMessageList?.[0]
        ?.text;
    if (!canceledText?.includes(canceledMarker) || !canceledText.includes("{{Case.Place")) {
      throw new Error("Новый текст отмены клиенту не сохранился");
    }

    const reminder = single(saved, CaseActionPresetKey.CustomerOrderReminder);
    if (
      reminder.trigger.relativeTime !== reminderOffset ||
      reminder.notificationProperties?.beginAcceptableTime !== deliveryWindow.begin ||
      reminder.notificationProperties.endAcceptableTime !== deliveryWindow.end
    ) {
      throw new Error("Срок или окно доставки напоминания не сохранились");
    }

    const states = single(saved, CaseActionPresetKey.ExecutorOrderCreated).caseParticipantFilter
      .caseParticipantStateList;
    if (states?.length !== executorStates.length || !executorStates.every((state) => states.includes(state))) {
      throw new Error("Состояния участия исполнителя не сохранились");
    }

    const timeChanged = channelsOf(single(saved, CaseActionPresetKey.CustomerOrderTimeChanged));
    if (timeChanged.join() !== timeChangedChannels.join()) {
      throw new Error("Email у уведомления о переносе времени должен быть отключён");
    }
    console.log("Проверить сохранённые правки:", JSON.stringify({ actions: saved.length }));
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
  console.log("case-actions-edit-service: все шаги выполнены, временный элемент удалён — OK");
}

void main().catch((cause: unknown) => {
  console.error("case-actions-edit-service: выполнение остановлено — FAILED");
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
