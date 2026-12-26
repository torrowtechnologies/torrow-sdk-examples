/**
 * Временная услуга с базовым набором действий и заказ на неё без своего списка: правка действий заказа одним вызовом.
 * `cases.editCaseActions` видит, что заказ наследует действия услуги, читает список услуги и правит его
 * (`source: Service`); после записи у заказа свой список с `rid` действий услуги и правкой, список услуги не меняется.
 * Повторный вызов с той же правкой ничего не пишет (`changed: false`, теперь `source: Case`). Результат читается
 * независимо, заказ и услуга удаляются. Сессия — через общий auth helper (env только для auth); retry нет.
 * @exampleMutates true
 */
import {
  CaseActionEditKind,
  CaseActionPresetKey,
  CaseActionSource,
  DeliveryChannel,
  findCaseActions,
  TorrowSdkEffectState,
  TorrowSdkError,
  type CaseAction,
  type CaseActionEdit,
} from "@torrow/sdk-client";
import { CaseActionPresets, type CaseActionBasePresetOptions } from "@torrow/sdk-client/builders";
import { defaultCaseActionPresetTexts } from "@torrow/sdk-case-action-texts";
import { createDemoService, deleteDemoService, type CreatedDemoService } from "../_shared/demo-service.js";
import { appealBookingPlan, appealSpec } from "../_shared/demo-service-specs/appeal.js";
import { bookViaOrderApi } from "../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

/** Базовый набор услуги: каналы Push и Telegram. */
const presetOptions: CaseActionBasePresetOptions = {
  languages: ["ru", "en"],
  texts: defaultCaseActionPresetTexts,
  channels: [DeliveryChannel.Push, DeliveryChannel.Telegram],
};

/** Новый текст уведомления клиенту об отмене — только у этого заказа. */
const canceledTexts = { ru: "Запись по этому заказу отменена.", en: "This booking is canceled." };

/** Правка (данные, JSON-совместима): текст отмены клиенту в текущих каналах действия; остальные не меняются. */
const editActions: CaseActionEdit[] = [
  {
    kind: CaseActionEditKind.Update,
    match: CaseActionPresetKey.CustomerOrderCanceled,
    patch: { texts: canceledTexts },
  },
];

/** Тексты сообщений действия по всем каналам и языкам. */
function textsOf(action: CaseAction | undefined): string[] {
  return (action?.notificationProperties?.deliveryChannelMessageList ?? []).flatMap((message) =>
    (message.multiLanguageMessage?.languageMessageList ?? []).map((variant) => variant.text ?? ""),
  );
}

/** Строчные `rid` списка в порядке записи. */
function ridsOf(list: readonly CaseAction[]): string[] {
  return list.map((action) => action.rid?.toLowerCase() ?? "");
}

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/case-actions-edit-case" });
  console.log("Открыть сессию: OK");

  // Создать временную услугу-заявку с базовым набором действий (поля — литералы).
  const created: CreatedDemoService = await createDemoService(
    client,
    {
      ...appealSpec,
      id: "case-actions-edit-case",
      serviceName: "SDK case actions: правка действий заказа (temp)",
      caseActions: CaseActionPresets.base(presetOptions),
    },
    { runId: String(Date.now()) },
  );
  const caseIds: string[] = [];
  console.log("Создать временную услугу:", JSON.stringify({ serviceId: created.serviceId }));

  // Удалить заказ и услугу и при провале проверки: их действия иначе слали бы реальные уведомления.
  try {
    // Создать заказ на услугу: своих действий у него нет, он наследует действия услуги.
    const order = await bookViaOrderApi(client, created, appealBookingPlan);
    caseIds.push(order.caseId);
    const serviceBefore = (await client.services.get(created.serviceId)).caseActionList ?? [];
    console.log("Создать заказ:", JSON.stringify({ caseId: order.caseId, serviceActions: serviceBefore.length }));

    // Один вызов: GET заказа → GET услуги (наследование) → правка → проверка → CAS PUT заказа.
    const edited = await client.cases.editCaseActions(order.caseId, editActions);
    if (!edited.changed || edited.source !== CaseActionSource.Service) {
      throw new Error(
        `Ожидалась запись списка услуги: ${JSON.stringify({ changed: edited.changed, source: edited.source })}`,
      );
    }
    console.log("Поправить действия заказа:", JSON.stringify({ changed: edited.changed, source: edited.source }));

    // Та же правка ещё раз: теперь правится свой список заказа, итог равен сохранённому — записи нет.
    const repeated = await client.cases.editCaseActions(order.caseId, editActions);
    if (repeated.changed || repeated.source !== CaseActionSource.Case) {
      throw new Error("Повторная правка своего списка заказа не должна ничего записывать");
    }
    console.log("Повторить ту же правку:", JSON.stringify({ changed: repeated.changed, source: repeated.source }));

    // Независимо прочитать заказ: свой список с rid действий услуги и новым текстом отмены.
    const effective = await client.cases.getEffectiveCaseActions(order.caseId);
    if (effective.source !== CaseActionSource.Case) {
      throw new Error("После правки у заказа должен быть свой список");
    }
    if (ridsOf(effective.actions).join() !== ridsOf(serviceBefore).join()) {
      throw new Error("rid действий заказа должны совпадать с rid действий услуги");
    }
    const canceled = findCaseActions(effective.actions, CaseActionPresetKey.CustomerOrderCanceled)[0];
    const texts = textsOf(canceled);

    // Сообщения набора обрамлены шапкой и подвалом канала, поэтому текст проверяется вхождением.
    const saved = (text: string) => text.includes(canceledTexts.ru) || text.includes(canceledTexts.en);
    if (texts.length === 0 || !texts.every(saved)) {
      throw new Error("Новый текст отмены клиенту не сохранился");
    }
    console.log(
      "Проверить список заказа:",
      JSON.stringify({ source: effective.source, actions: effective.actions.length }),
    );

    // Список услуги не изменился: правка касается только заказа.
    const serviceAfter = (await client.services.get(created.serviceId)).caseActionList ?? [];
    if (JSON.stringify(serviceAfter) !== JSON.stringify(serviceBefore)) {
      throw new Error("Список действий услуги не должен меняться");
    }
    console.log("Проверить список услуги: OK");
  } finally {
    // Удалить заказ, услугу и её ресурсы.
    await deleteDemoService(client, created, { caseIds });
    console.log("Удалить временные данные: OK");
  }
  console.log("case-actions-edit-case: все шаги выполнены, временные данные удалены — OK");
}

void main().catch((cause: unknown) => {
  console.error("case-actions-edit-case: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());
    console.error(cause.publicMessage ?? "Не удалось выполнить операцию с заказом.");
    if (cause.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error("Исход записи неизвестен: отдельно прочитайте заказ перед повтором или удалением.");
    }
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }

  // Автоматического повтора нет: сервер мог применить запись до потери подтверждения.
  process.exitCode = 1;
});
