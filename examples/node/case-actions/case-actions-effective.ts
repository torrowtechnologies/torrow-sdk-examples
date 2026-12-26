/**
 * Наследование действий заказом: свой список заказа заменяет действия услуги, сброс в null возвращает их.
 * Создаёт временную услугу с действием и заказ на неё, проверяет `cases.getEffectiveCaseActions` и удаляет данные.
 * Сессия — через общий auth helper (env только для auth). При отказе автоматических retry нет.
 */
import {
  CaseActionMessage,
  CaseActionRecipients,
  CaseActions,
  CaseActionSource,
  CaseActionTrigger,
  CaseEventType,
  CaseParticipantState,
  DeliveryChannel,
  findCaseActions,
  SECONDS_PER_HOUR,
  TorrowSdkError,
  type CaseAction,
  type EffectiveCaseActions,
  type TorrowClient,
} from "@torrow/sdk-client";
import { createDemoService, deleteDemoService, type CreatedDemoService } from "../_shared/demo-service.js";
import { appealBookingPlan, appealSpec } from "../_shared/demo-service-specs/appeal.js";
import { bookViaOrderApi } from "../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

/** Срок напоминания из услуги: за 2 ч до начала. */
const serviceReminderTrigger: CaseActionTrigger = CaseActionTrigger.relativeToStart(-2 * SECONDS_PER_HOUR);

/** Действие услуги: напоминание клиенту, его наследуют заказы без своего списка. */
const serviceReminder: CaseAction = CaseActions.reminder({
  trigger: serviceReminderTrigger,
  to: CaseActionRecipients.customer(),
  participantStates: [CaseParticipantState.Registered, CaseParticipantState.Approving],
  messages: CaseActionMessage.channels([DeliveryChannel.Push], { ru: "Напоминаем о заказе.", en: "Order reminder." }),
});

/** Собственное действие заказа: заменяет весь список услуги. */
const caseOwnAction: CaseAction = CaseActions.reminder({
  trigger: CaseActionTrigger.onOperation(CaseEventType.CheckIn),
  to: CaseActionRecipients.executor(),
  participantStates: [CaseParticipantState.Registered, CaseParticipantState.Approving],
  messages: CaseActionMessage.channels([DeliveryChannel.Push], { ru: "Заказ обновлён.", en: "Order updated." }),
});

/** Проверяет источник и что в действующем списке ровно одно действие с ожидаемым триггером. */
function assertEffective(
  effective: EffectiveCaseActions,
  source: CaseActionSource,
  expected: CaseActionTrigger,
  step: string,
): void {
  if (effective.source !== source) {
    throw new Error(`${step}: ожидался источник ${source}, получен ${effective.source}`);
  }
  if (effective.actions.length !== 1 || findCaseActions(effective.actions, { trigger: expected }).length !== 1) {
    throw new Error(`${step}: ожидалось одно действие с заданным триггером, получено ${effective.actions.length}`);
  }
}

/** Пишет заказу свой список или `null` и проверяет результат. */
async function patchCaseActions(client: TorrowClient, caseId: string, list: CaseAction[] | null): Promise<void> {
  const patched = await client.cases.patch(caseId, { caseActionList: list });
  if (!patched.changed) {
    throw new Error("patch заказа не изменил caseActionList");
  }
}

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/case-actions-effective" });
  console.log("Открыть сессию: OK");

  // Создать временную услугу-заявку с одним действием (поля — литералы).
  const created: CreatedDemoService = await createDemoService(
    client,
    {
      ...appealSpec,
      id: "case-actions-effective",
      serviceName: "SDK case actions: наследование заказом (temp)",
      caseActions: [serviceReminder],
    },
    { runId: String(Date.now()) },
  );
  const caseIds: string[] = [];
  console.log("Создать временную услугу:", JSON.stringify({ serviceId: created.serviceId }));

  try {
    // Создать заказ на услугу: своих действий у него нет.
    const order = await bookViaOrderApi(client, created, appealBookingPlan);
    caseIds.push(order.caseId);
    console.log("Создать заказ:", JSON.stringify({ caseId: order.caseId }));

    // Новый заказ наследует действия услуги.
    const inherited = await client.cases.getEffectiveCaseActions(order.caseId);
    assertEffective(inherited, CaseActionSource.Service, serviceReminderTrigger, "Новый заказ");
    console.log("Новый заказ наследует действия услуги:", JSON.stringify({ source: inherited.source }));

    // Дать заказу свой список: он полностью заменяет список услуги.
    await patchCaseActions(client, order.caseId, [caseOwnAction]);
    const own = await client.cases.getEffectiveCaseActions(order.caseId);
    assertEffective(own, CaseActionSource.Case, caseOwnAction.trigger, "Свой список заказа");
    console.log("Свой список заказа действует:", JSON.stringify({ source: own.source }));

    // Сбросить список заказа в null: заказ снова получает действия услуги.
    await patchCaseActions(client, order.caseId, null);
    const reset = await client.cases.getEffectiveCaseActions(order.caseId);
    assertEffective(reset, CaseActionSource.Service, serviceReminderTrigger, "После сброса в null");
    console.log("После сброса в null действуют действия услуги:", JSON.stringify({ source: reset.source }));
  } finally {
    // Удалить заказ, услугу и её ресурсы.
    await deleteDemoService(client, created, { caseIds });
    console.log("Удалить временные данные: OK");
  }
  console.log("case-actions-effective: все шаги выполнены, временные данные удалены — OK");
}

void main().catch((cause: unknown) => {
  console.error("case-actions-effective: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());
    console.error(cause.publicMessage ?? "Не удалось выполнить операцию с заказом.");
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }
  process.exitCode = 1;
});
