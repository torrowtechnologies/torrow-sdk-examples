/**
 * Временная услуга: найти и поправить действие набора по умолчанию по ключу и постоянному `rid`.
 * Услуга создаётся базовым набором; после чтения действие отмены клиенту находится ключом набора
 * (`CaseActionPresetKey` как фильтр), правится `updateCaseActions` и записывается `services.patch` с проверкой
 * версии. Независимое чтение проверяет, что `rid` всех действий равны `CaseActionPresets.ridOf(key)` и после правки не
 * изменились. Дубль `rid` показан локально — `validateCaseActions` находит его до HTTP.
 * Сессия — через общий auth helper (env только для auth). Услуга удаляется и при провале проверки; retry нет.
 * @exampleMutates true
 */
import {
  addCaseAction,
  CaseActionPresetKey,
  CaseActionProblemReason,
  CaseParticipantState,
  DeliveryChannel,
  findCaseActions,
  TorrowSdkEffectState,
  TorrowSdkError,
  updateCaseActions,
  validateCaseActions,
  type CaseAction,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { CaseActionPresets, type CaseActionBasePresetOptions } from "@torrow/sdk-client/builders";
import { defaultCaseActionPresetTexts } from "@torrow/sdk-case-action-texts";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

/** Базовый набор: ru (default) и en, тексты по умолчанию. */
const presetOptions: CaseActionBasePresetOptions = {
  languages: ["ru", "en"],
  texts: defaultCaseActionPresetTexts,
  channels: [DeliveryChannel.Push, DeliveryChannel.Telegram, DeliveryChannel.Max],
};

/** Действие, которое правит пример: уведомление клиенту об отмене заказа. */
const editedKey = CaseActionPresetKey.CustomerOrderCanceled;

/** Новые состояния участника для уведомления об отмене: только зарегистрированные. */
const editedParticipantStates = [CaseParticipantState.Registered];

// Поля услуги — литералы; набор действий передаётся явно.
const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK case actions: rid набора (temp)",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
  needApproval: false,
  caseActionList: CaseActionPresets.base(presetOptions),
};

/** Проверяет, что у каждого действия есть ключ набора, а `rid` равен постоянному `rid` этого ключа. */
function assertPresetRids(actions: readonly CaseAction[], step: string): void {
  for (const action of actions) {
    const key = CaseActionPresets.keyOf(action);
    if (key === undefined || action.rid !== CaseActionPresets.ridOf(key)) {
      throw new Error(`${step}: rid ${action.rid ?? "—"} не является постоянным rid действия набора`);
    }
  }
}

async function main(): Promise<void> {
  // Копия действия набора дала бы два действия с одним rid: validateCaseActions находит это до HTTP.
  const preset = CaseActionPresets.base(presetOptions);
  const duplicateProblems = validateCaseActions(addCaseAction(preset, preset[0]!));
  if (!duplicateProblems.some((problem) => problem.code === CaseActionProblemReason.DuplicateRid)) {
    throw new Error("validateCaseActions должен найти дубль rid");
  }
  console.log("Проверка дубля rid:", JSON.stringify({ problems: duplicateProblems.length }));

  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/case-actions-preset-rids" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль — владельца временной услуги.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временной услуги");
  }
  console.log("Выбрать профиль: OK");

  // Создать временную услугу с базовым набором.
  const created = await client.services.create(serviceDraft, { profileId });
  if (!created.id) {
    throw new Error("Create не вернул ID услуги");
  }
  const itemId = created.id;
  console.log("Создать временную услугу:", JSON.stringify({ itemId }));

  let deleted = false;

  // Удалить временную услугу и при провале проверки: её действия иначе слали бы реальные уведомления.
  try {
    // Прочитать сохранённый список: сервер сохранил постоянные rid набора.
    const before = await client.services.get(itemId);
    const version = before.meta?.version;
    if (!version) {
      throw new Error("Для явного CAS нужна версия услуги");
    }
    const actionsBefore = before.caseActionList ?? [];
    assertPresetRids(actionsBefore, "После создания");
    console.log("Проверить rid после создания:", JSON.stringify({ actions: actionsBefore.length }));

    // Найти действие по ключу и поправить его; rid исходного действия сохраняется.
    if (findCaseActions(actionsBefore, editedKey).length !== 1) {
      throw new Error("Действие отмены клиенту не найдено по ключу");
    }
    const actions = updateCaseActions(actionsBefore, editedKey, { participantStates: editedParticipantStates });
    const patched = await client.services.patch(itemId, { caseActionList: actions }, { versionToCheck: version });
    console.log("Записать правку с проверкой версии:", JSON.stringify({ changed: patched.changed }));

    // Независимо прочитать результат: состав прежний, rid не изменились, правка применилась.
    const saved = (await client.services.get(itemId)).caseActionList ?? [];
    if (saved.length !== actionsBefore.length) {
      throw new Error(`Ожидалось ${actionsBefore.length} действий, получено ${saved.length}`);
    }
    assertPresetRids(saved, "После правки");
    const edited = findCaseActions(saved, editedKey);
    const states = edited[0]?.caseParticipantFilter.caseParticipantStateList ?? [];
    if (
      edited.length !== 1 ||
      edited[0]!.rid !== CaseActionPresets.ridOf(editedKey) ||
      states.length !== editedParticipantStates.length ||
      !editedParticipantStates.every((state) => states.includes(state))
    ) {
      throw new Error("Правка уведомления об отмене клиенту не сохранилась");
    }
    console.log("Проверить rid и правку после записи:", JSON.stringify({ rid: edited[0]!.rid }));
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
  console.log("case-actions-preset-rids: все шаги выполнены, временный элемент удалён — OK");
}

void main().catch((cause: unknown) => {
  console.error("case-actions-preset-rids: выполнение остановлено — FAILED");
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
