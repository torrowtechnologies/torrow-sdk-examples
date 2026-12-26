/**
 * Временная услуга: изменить напоминание функциями списка действий и patch с проверкой версии.
 * Создаёт и удаляет свой элемент; сессия — через общий auth helper (env только для auth).
 * Сообщения показывают пройденные шаги и итог; при отказе автоматических retry/cleanup нет.
 */
import {
  addCaseAction,
  CaseActionMessage,
  CaseActionRecipients,
  CaseActions,
  CaseActionTrigger,
  CaseActionType,
  CaseEventType,
  CaseParticipantState,
  DeliveryChannel,
  findCaseActions,
  removeCaseActions,
  SECONDS_PER_HOUR,
  TorrowSdkEffectState,
  TorrowSdkError,
  UserType,
  type CaseAction,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { ServiceBuilder } from "@torrow/sdk-client/builders";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

/** Исходный срок напоминания клиенту: за 26 ч до начала. */
const initialReminderTrigger: CaseActionTrigger = CaseActionTrigger.relativeToStart(-26 * SECONDS_PER_HOUR);
/** Новый срок напоминания клиенту: за 2 ч до начала. */
const changedReminderTrigger: CaseActionTrigger = CaseActionTrigger.relativeToStart(-2 * SECONDS_PER_HOUR);

/** Напоминание клиенту на двух языках; первый язык — default, сервер отправляет его. */
function customerReminder(trigger: CaseActionTrigger, ru: string, en: string): CaseAction {
  return CaseActions.reminder({
    trigger,
    to: CaseActionRecipients.customer(),
    participantStates: [CaseParticipantState.Registered, CaseParticipantState.Approving],
    messages: CaseActionMessage.channels([DeliveryChannel.Push, DeliveryChannel.Email], { ru, en }),
  });
}

/** Уведомление исполнителю о новом заказе; не меняется и должно сохранить rid после patch. */
const executorOnCheckIn: CaseAction = CaseActions.reminder({
  trigger: CaseActionTrigger.onOperation(CaseEventType.CheckIn),
  to: CaseActionRecipients.executor(),
  participantStates: [CaseParticipantState.Registered, CaseParticipantState.Approving],
  messages: CaseActionMessage.channels([DeliveryChannel.Push], { ru: "Поступил новый заказ.", en: "A new order." }),
});

// Поля услуги — литералы; env используется только общим auth helper.
const serviceDraft: ServiceItemForCreateOrUpdate = ServiceBuilder.create({
  name: "SDK case actions: напоминание (temp)",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
  needApproval: false,
})
  .withCaseActions([
    customerReminder(initialReminderTrigger, "Напоминаем о Вашем заказе.", "The reminder about your order."),
    executorOnCheckIn,
  ])
  .build().body;

/** Проверяет, что фильтр находит ровно `expected` действий. */
function assertCount(
  list: readonly CaseAction[] | null | undefined,
  found: CaseAction[],
  expected: number,
  what: string,
) {
  if (found.length !== expected) {
    throw new Error(`${what}: ожидалось ${expected}, найдено ${found.length} из ${list?.length ?? 0}`);
  }
}

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/case-actions-service-reminder" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временной услуги");
  }
  console.log("Выбрать профиль: OK");

  // Создать временную услугу с двумя действиями.
  const created = await client.services.create(serviceDraft, { profileId });
  if (!created.id) {
    throw new Error("Create не вернул ID услуги");
  }
  const itemId = created.id;
  console.log("Создать временную услугу:", JSON.stringify({ itemId }));

  // Прочитать список действий: напоминание за 26 ч на месте, фильтр участников читается как UserType.Any.
  const before = await client.services.get(itemId);
  const version = before.meta?.version;
  if (!version) {
    throw new Error("Для явного CAS нужна версия услуги");
  }
  const actionsBefore = before.caseActionList;
  assertCount(actionsBefore, actionsBefore ?? [], 2, "Действий услуги");
  assertCount(
    actionsBefore,
    findCaseActions(actionsBefore, { trigger: initialReminderTrigger }),
    1,
    "Напоминаний за 26 ч",
  );
  if (actionsBefore?.some((action) => action.caseParticipantFilter.userType !== UserType.Any)) {
    throw new Error("Фильтр участников должен читаться как UserType.Any");
  }
  const executorRid = findCaseActions(actionsBefore, { operation: CaseEventType.CheckIn })[0]?.rid;
  if (!executorRid) {
    throw new Error("Сервер не вернул rid действия исполнителя");
  }
  console.log("Прочитать действия услуги:", JSON.stringify({ count: actionsBefore?.length, version }));

  // Заменить напоминание функциями списка: вход не меняется, получается новый массив.
  let actions = removeCaseActions(actionsBefore, { type: CaseActionType.Reminder, trigger: initialReminderTrigger });
  actions = addCaseAction(
    actions,
    customerReminder(changedReminderTrigger, "Через 2 часа ваш визит.", "Your visit is in 2 hours."),
  );
  const patched = await client.services.patch(itemId, { caseActionList: actions }, { versionToCheck: version });
  console.log(
    "Изменить напоминание с проверкой версии:",
    JSON.stringify({ changed: patched.changed, version: patched.item.meta?.version }),
  );

  // Независимо прочитать результат.
  const after = await client.services.get(itemId);
  const actionsAfter = after.caseActionList;
  assertCount(actionsAfter, actionsAfter ?? [], 2, "Действий после изменения");
  assertCount(
    actionsAfter,
    findCaseActions(actionsAfter, { trigger: initialReminderTrigger }),
    0,
    "Напоминаний за 26 ч",
  );
  assertCount(
    actionsAfter,
    findCaseActions(actionsAfter, { trigger: changedReminderTrigger }),
    1,
    "Напоминаний за 2 ч",
  );
  assertCount(
    actionsAfter,
    findCaseActions(actionsAfter, { rid: executorRid }),
    1,
    "Действий исполнителя с прежним rid",
  );
  console.log("Проверить список после изменения: OK");

  // Удалить временную услугу.
  const cleanupVersion = after.meta?.version;
  if (!cleanupVersion) {
    throw new Error("Нет подтверждённой версии для удаления временной услуги");
  }
  const deletedCount = await client.services.delete(itemId, {
    versionToCheck: cleanupVersion,
  });
  if (deletedCount !== 1) {
    throw new Error("Ожидалось удаление одного временного элемента, удалено: " + deletedCount);
  }
  console.log("Удалить временную услугу:", JSON.stringify({ deletedCount }));
  console.log("case-actions-service-reminder: все шаги выполнены, временный элемент удалён — OK");
}

void main().catch((cause: unknown) => {
  console.error("case-actions-service-reminder: выполнение остановлено — FAILED");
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
