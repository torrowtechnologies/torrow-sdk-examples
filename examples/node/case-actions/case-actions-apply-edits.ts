/**
 * Временная услуга: многошаговая правка списка действий декларативными правками `applyCaseActionEdits`.
 * Услуга создаётся с базовым набором без Max (каналы Push и Telegram), затем список читается и правится списком
 * правок-данных (`CaseActionEdit`, можно передать через JSON): убрать уведомления об изменении адреса, добавить
 * напоминание за 2 ч, подключить Max. `validateCaseActions` проверяет итог и отдаёт все проблемы сразу — это показано
 * локально, без HTTP. Правка записывается `services.patch` с проверкой версии, результат читается независимо, услуга
 * удаляется.
 * Сессия — через общий auth helper (env только для auth). Услуга удаляется и при провале проверки; retry нет.
 * @exampleMutates true
 */
import {
  applyCaseActionEdits,
  CaseActionEditKind,
  CaseActionMessage,
  CaseActionPresetKey,
  CaseActionRecipients,
  CaseActions,
  CaseActionTrigger,
  CaseEventType,
  CaseState,
  DeliveryChannel,
  findCaseActions,
  SECONDS_PER_HOUR,
  TorrowSdkEffectState,
  TorrowSdkError,
  validateCaseActions,
  type CaseAction,
  type CaseActionEdit,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { CaseActionPresets, type CaseActionBasePresetOptions } from "@torrow/sdk-client/builders";
import { defaultCaseActionPresetTexts } from "@torrow/sdk-case-action-texts";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

/** Базовый набор услуги, созданной до появления канала Max. */
const presetOptions: CaseActionBasePresetOptions = {
  languages: ["ru", "en"],
  texts: defaultCaseActionPresetTexts,
  channels: [DeliveryChannel.Push, DeliveryChannel.Telegram],
};

// Поля услуги — литералы; набор действий передаётся явно.
const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK case actions: правки списка (temp)",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
  needApproval: false,
  caseActionList: CaseActionPresets.base(presetOptions),
};

/** Новое напоминание клиенту за 2 ч до начала заказа. */
const twoHoursBefore = CaseActionTrigger.relativeToStart(-2 * SECONDS_PER_HOUR);

/** Правки списка — данные: их можно сохранить, передать через JSON и применить позже. */
const edits: CaseActionEdit[] = [
  // Действия набора находятся по ключу (постоянный rid), без подбора семантического фильтра.
  { kind: CaseActionEditKind.Remove, match: CaseActionPresetKey.CustomerOrderPlaceChanged },
  { kind: CaseActionEditKind.Remove, match: CaseActionPresetKey.ExecutorOrderPlaceChanged },
  {
    kind: CaseActionEditKind.Add,
    action: CaseActions.reminder({
      trigger: twoHoursBefore,
      to: CaseActionRecipients.customer(),
      messages: CaseActionMessage.channels([DeliveryChannel.Push, DeliveryChannel.Telegram], {
        ru: "Через 2 часа ваш визит.",
        en: "Your visit is in 2 hours.",
      }),
    }),
  },
  { kind: CaseActionEditKind.ConnectMax },
];

/** Каналы сообщений действия в порядке записи. */
function channelsOf(action: CaseAction): (DeliveryChannel | undefined)[] {
  return (
    action.notificationProperties?.deliveryChannelMessageList?.map((message) => message.deliveryChannelList?.[0]) ?? []
  );
}

async function main(): Promise<void> {
  // Проблемы итогового списка validateCaseActions отдаёт все сразу; HTTP не выполняется.
  const invalid = applyCaseActionEdits(null, [
    {
      kind: CaseActionEditKind.Add,
      action: CaseActions.changeCase({ trigger: CaseActionTrigger.relativeToEnd(0), state: CaseState.Completed }),
    },
    {
      kind: CaseActionEditKind.Add,
      action: CaseActions.changeCase({ trigger: CaseActionTrigger.relativeToEnd(0), state: CaseState.Closed }),
    },
  ]);
  const problems = validateCaseActions(invalid);
  if (problems.length !== 2) {
    throw new Error("validateCaseActions должен найти две проблемы ChangeCase не в Waiting/Verifying");
  }
  console.log("Проверка списка до записи:", JSON.stringify({ problems: problems.length }));

  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/case-actions-apply-edits" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль — владельца временной услуги.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временной услуги");
  }
  console.log("Выбрать профиль: OK");

  // Создать временную услугу с 11 действиями базового набора без Max.
  const created = await client.services.create(serviceDraft, { profileId });
  if (!created.id) {
    throw new Error("Create не вернул ID услуги");
  }
  const itemId = created.id;
  console.log("Создать временную услугу:", JSON.stringify({ itemId }));

  let deleted = false;

  // Удалить временную услугу и при провале проверки: её действия иначе слали бы реальные уведомления.
  try {
    // Прочитать сохранённый список и версию для CAS.
    const before = await client.services.get(itemId);
    const version = before.meta?.version;
    if (!version) {
      throw new Error("Для явного CAS нужна версия услуги");
    }

    // Правки применяются по порядку; вход (before.caseActionList) не меняется. Правки прошли JSON — как от агента.
    const actions = applyCaseActionEdits(before.caseActionList, JSON.parse(JSON.stringify(edits)) as CaseActionEdit[]);
    const patched = await client.services.patch(itemId, { caseActionList: actions }, { versionToCheck: version });
    console.log("Записать правку с проверкой версии:", JSON.stringify({ changed: patched.changed }));

    // Независимо прочитать результат: 11 − 2 (адрес) + 1 (напоминание) = 10 действий.
    const saved = (await client.services.get(itemId)).caseActionList ?? [];
    if (saved.length !== 10) {
      throw new Error("Ожидалось 10 сохранённых действий, получено " + saved.length);
    }
    if (findCaseActions(saved, { operation: CaseEventType.UpdateCasePlace }).length !== 0) {
      throw new Error("Уведомления об изменении адреса должны быть удалены");
    }
    if (findCaseActions(saved, { trigger: twoHoursBefore }).length !== 1) {
      throw new Error("Должно быть одно напоминание за 2 ч");
    }
    for (const action of saved) {
      const channels = channelsOf(action);
      if (channels.includes(DeliveryChannel.Telegram) !== channels.includes(DeliveryChannel.Max)) {
        throw new Error("Max должен быть в каждом действии с Telegram");
      }
    }
    console.log("Проверить сохранённый список:", JSON.stringify({ actions: saved.length }));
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
  console.log("case-actions-apply-edits: все шаги выполнены, временный элемент удалён — OK");
}

void main().catch((cause: unknown) => {
  console.error("case-actions-apply-edits: выполнение остановлено — FAILED");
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
