/**
 * Временное событие: Date, CAS, изменение и удаление цен, очистка и no-op.
 * Создаёт и удаляет свой элемент; сессия — через общий auth helper (env только для auth).
 * Сообщения показывают пройденные шаги и итог; при отказе автоматических retry/cleanup нет.
 */
import {
  DeliveryChannel,
  CaseParticipantState,
  type CaseAction,
  CaseActions,
  CaseActionMessage,
  CaseActionRecipients,
  CaseActionTrigger,
  SECONDS_PER_HOUR,
  CaseType,
  CaseState,
  generateRid,
  type CaseItemForCreateOrUpdate,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  TorrowSdkEffectState,
  type CaseItemPatch,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { assertGeneratedRid, assertPreservedRid, assertRidWasNotAdded } from "../_shared/assert-rid.js";

const explicitScheduleRid = generateRid();
const explicitActionRid = generateRid();
const explicitPriceScheduleRid = generateRid();

/** Reminder за час до начала, собранный фабриками: клиенту push с текстом в стандартной обёртке канала. */
function buildReminderAction(rid?: string): CaseAction {
  const action = CaseActions.reminder({
    trigger: CaseActionTrigger.relativeToStart(-SECONDS_PER_HOUR),
    to: CaseActionRecipients.customer(),
    participantStates: [CaseParticipantState.Registered],
    caseStates: [CaseState.Waiting],
    messages: CaseActionMessage.channels([DeliveryChannel.Push], { ru: "Напоминание SDK" }),
  });

  // rid задаётся только явно: без него фасад сгенерирует его на копии тела.
  return rid ? { ...action, rid } : action;
}

// Значения сущности — литералы. Перед live запуском выберите подходящие будущие даты; env нужен только общему auth helper.
const fields: CaseItemPatch = {
  name: "Событие SDK patch",
  description: "Обновлённая конфигурация",
  beginDate: new Date("2030-01-01T10:00:00.000Z"),
  endDate: new Date("2030-01-01T11:00:00.000Z"),
  maxConsumerQuantity: 5,
  bookingConsumerQuantity: 0,
  schedule: {
    // rid намеренно отсутствует: типизированный фасад создаёт его на копии patch.
    scheduleRanges: [
      { beginning: new Date("2030-01-01T10:00:00.000Z"), ending: new Date("2030-01-01T11:00:00.000Z") },
      {
        rid: explicitScheduleRid,
        beginning: new Date("2030-01-02T10:00:00.000Z"),
        ending: new Date("2030-01-02T11:00:00.000Z"),
      },
    ],
  },

  // Первый action получает RID в фасаде, второй сохраняет заранее созданную идентичность.
  caseActionList: [buildReminderAction(), buildReminderAction(explicitActionRid)],

  // Полное представление заменяет все ценовые записи; деньги SDK не вычисляет.
  priceInfo: {
    settings: [
      {
        priceProperties: { salePrice: 100, currencyCode: "RUB" },
        schedule: {
          scheduleRanges: [
            { beginning: new Date("2030-02-01T10:00:00.000Z"), ending: new Date("2030-02-01T11:00:00.000Z") },
            {
              rid: explicitPriceScheduleRid,
              beginning: new Date("2030-02-02T10:00:00.000Z"),
              ending: new Date("2030-02-02T11:00:00.000Z"),
            },
          ],
        },
      },
      { priceProperties: { salePrice: 200, currencyCode: "RUB" } },
    ],
  },
};

const createDraft: CaseItemForCreateOrUpdate = {
  name: "Временное событие SDK",
  caseType: CaseType.Time,
  beginDate: new Date("2030-01-01T09:00:00.000Z"),
  endDate: new Date("2030-01-01T10:00:00.000Z"),
};

const remainingPrice: CaseItemPatch = {
  priceInfo: { settings: [{ priceProperties: { salePrice: 200, currencyCode: "RUB" } }] },
};

const clearFields: CaseItemPatch = { priceInfo: null, description: null, appendixList: [] };

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/cases-patch" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Для создания временного события нужен профиль пользователя");
  }
  console.log("Выбрать профиль: OK");

  // Отдельное временное событие позволяет изучить конфигурацию без изменения рабочих заказов и брони.
  // Создать временное событие.
  const created = await client.cases.create(createDraft, { profileId });
  if (!created.id) {
    throw new Error("create не вернул ID события");
  }
  const itemId = created.id;
  console.log("Создать временное событие:", JSON.stringify({ itemId }));

  // Прочитать событие и проверить версию.
  const before = await client.cases.get(itemId);
  const version = before.meta?.version;
  if (!version) {
    throw new Error("Для CAS нужна версия события, не personalInfo.meta");
  }
  console.log("Прочитать событие и проверить версию:", JSON.stringify({ version }));

  // Внешняя версия защищает решение, принятое по before; внутренний GET и CAS PUT остаются частью patch.
  // Изменить поля с явной проверкой версии.
  const updated = await client.cases.patch(itemId, fields, { versionToCheck: version });
  assertGeneratedRid(updated.item.schedule?.scheduleRanges?.[0]?.rid, "case.schedule.scheduleRanges[0]");
  assertPreservedRid(
    updated.item.schedule?.scheduleRanges?.[1]?.rid,
    explicitScheduleRid,
    "case.schedule.scheduleRanges[1]",
  );
  assertGeneratedRid(updated.item.caseActionList?.[0]?.rid, "case.caseActionList[0]");
  assertPreservedRid(updated.item.caseActionList?.[1]?.rid, explicitActionRid, "case.caseActionList[1]");
  assertGeneratedRid(
    updated.item.priceInfo?.settings?.[0]?.schedule?.scheduleRanges?.[0]?.rid,
    "case.priceInfo.settings[0].schedule.scheduleRanges[0]",
  );
  assertPreservedRid(
    updated.item.priceInfo?.settings?.[0]?.schedule?.scheduleRanges?.[1]?.rid,
    explicitPriceScheduleRid,
    "case.priceInfo.settings[0].schedule.scheduleRanges[1]",
  );
  assertRidWasNotAdded(fields.schedule?.scheduleRanges?.[0]?.rid, "case patch.schedule.scheduleRanges[0]");
  assertRidWasNotAdded(fields.caseActionList?.[0]?.rid, "case patch.caseActionList[0]");
  console.log(
    "Изменить поля с явной проверкой версии:",
    JSON.stringify({ changed: updated.changed, version: updated.item.meta?.version }),
  );
  console.log("RID расписаний, цен и действий события: automatic + explicit — OK");

  // Удаляем первую ценовую запись передачей полного оставшегося списка.
  // Удалить первую ценовую запись.
  const firstPriceCleared = await client.cases.patch(itemId, remainingPrice);
  console.log("Удалить первую ценовую запись:", JSON.stringify({ changed: firstPriceCleared.changed }));

  // Полная форма снимает всю область цены; списки заменяются целиком, null описания означает явную очистку.
  // Очистить цены, описание и приложения.
  const cleared = await client.cases.patch(itemId, clearFields);
  if (!cleared.item.name) {
    throw new Error("ACK не содержит название события");
  }
  console.log("Очистить цены, описание и приложения:", JSON.stringify({ changed: cleared.changed }));

  // Проверить no-op без повторной записи.
  const repeatFields: CaseItemPatch = { name: cleared.item.name };
  const unchanged = await client.cases.patch(itemId, repeatFields);

  if (unchanged.changed) {
    throw new Error("Ожидался no-op без повторного PUT");
  }
  console.log(
    "Проверить no-op без повторной записи:",
    JSON.stringify({ noOp: !unchanged.changed, version: unchanged.item.meta?.version }),
  );

  // Жизненный цикл/участие/бронирование изменяются отдельными методами, общий patch их не выполняет.
  // Cleanup разрешён только после успешных ACK и с последней подтверждённой версией.
  // Удалить временное событие.
  const lastVersion = unchanged.item.meta?.version;
  if (!lastVersion) {
    throw new Error("Нет подтверждённой версии для удаления временного события");
  }
  const deletedCount = await client.cases.delete(itemId, {
    versionToCheck: lastVersion,
  });
  if (deletedCount !== 1) {
    throw new Error("Ожидалось удаление одного временного элемента, удалено: " + deletedCount);
  }
  console.log("Удалить временное событие:", JSON.stringify({ deletedCount }));
  console.log("cases: все шаги выполнены, временный элемент удалён — OK");
}

void main().catch((cause: unknown) => {
  console.error("cases: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());

    // Пояснение предназначено для человека; optional-поле не заменяет category/effects для решений.
    console.error(cause.publicMessage ?? "Не удалось выполнить операцию с событием.");
    if (cause.category === TorrowSdkErrorCategory.VersionConflict) {
      console.error("Событие изменилось: прочитайте его и заново примите решение.");
    }
    if (cause.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error("Исход item-записи неизвестен: отдельно прочитайте состояние перед повтором или удалением.");
    }
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }

  // Retry/cleanup после Unknown не автоматизируются: сервер мог изменить item и связанные данные до потери ответа.
  process.exitCode = 1;
});
