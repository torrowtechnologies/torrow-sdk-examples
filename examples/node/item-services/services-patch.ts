/**
 * Временная услуга: CAS, очистка, no-op и ожидаемый конфликт устаревшей версии.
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
  CaseState,
  generateRid,
  type ServiceItemForCreateOrUpdate,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  TorrowSdkEffectState,
  type ServiceItemPatch,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";
import { assertGeneratedRid, assertPreservedRid, assertRidWasNotAdded } from "../_shared/assert-rid.js";

const explicitScheduleRid = generateRid();
const explicitActionRid = generateRid();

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

// Поля услуги — литералы; env используется только общим auth helper.
const fields: ServiceItemPatch = {
  name: "SDK patch: услуга после изменения",
  description: "Многополевое изменение без замены соседних данных",
  needApproval: false,
  orderQuote: 4,

  schedule: {
    scheduleRanges: [
      { beginning: new Date("2030-01-01T09:00:00.000Z"), ending: new Date("2030-01-01T10:00:00.000Z") },
      {
        rid: explicitScheduleRid,
        beginning: new Date("2030-01-02T09:00:00.000Z"),
        ending: new Date("2030-01-02T10:00:00.000Z"),
      },
    ],
  },

  // Первый action получает RID в фасаде, второй хранит заранее созданную идентичность для стабильного повтора.
  caseActionList: [buildReminderAction(), buildReminderAction(explicitActionRid)],
};

const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK service patch (temp)",
  needApproval: true,

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

const clearFields: ServiceItemPatch = { checkinPermission: null, appendixList: [] };

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/services-patch" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временной услуги");
  }
  console.log("Выбрать профиль: OK");

  // Создать временную услугу.
  const created = await client.services.create(serviceDraft, { profileId });
  if (!created.id) {
    throw new Error("Create не вернул ID услуги");
  }
  const itemId = created.id;
  console.log("Создать временную услугу:", JSON.stringify({ itemId }));

  // Прочитать услугу и проверить версию.
  const before = await client.services.get(itemId);
  const version = before.meta?.version;
  if (!version) {
    throw new Error("Для явного CAS нужна версия услуги");
  }
  console.log("Прочитать услугу и проверить версию:", JSON.stringify({ version }));

  // Изменить поля с явной проверкой версии.
  const updated = await client.services.patch(itemId, fields, { versionToCheck: version });
  assertGeneratedRid(updated.item.schedule?.scheduleRanges?.[0]?.rid, "service.schedule.scheduleRanges[0]");
  assertPreservedRid(
    updated.item.schedule?.scheduleRanges?.[1]?.rid,
    explicitScheduleRid,
    "service.schedule.scheduleRanges[1]",
  );
  assertGeneratedRid(updated.item.caseActionList?.[0]?.rid, "service.caseActionList[0]");
  assertPreservedRid(updated.item.caseActionList?.[1]?.rid, explicitActionRid, "service.caseActionList[1]");
  assertRidWasNotAdded(fields.schedule?.scheduleRanges?.[0]?.rid, "service patch.schedule.scheduleRanges[0]");
  assertRidWasNotAdded(fields.caseActionList?.[0]?.rid, "service patch.caseActionList[0]");
  console.log(
    "Изменить поля с явной проверкой версии:",
    JSON.stringify({ changed: updated.changed, version: updated.item.meta?.version }),
  );
  console.log("RID расписания и действий услуги: automatic + explicit — OK");

  // Подтверждённая очистка: null снимает объект check-in, [] заменяет весь список приложений.
  // Очистить check-in и список приложений.
  await client.services.patch(itemId, clearFields);
  if (!updated.item.name) {
    throw new Error("ACK не содержит имя услуги");
  }
  console.log("Очистить check-in и список приложений: OK");

  // Проверить no-op без повторной записи.
  const repeatFields: ServiceItemPatch = { name: updated.item.name };
  const unchanged = await client.services.patch(itemId, repeatFields);

  if (unchanged.changed) {
    throw new Error("Ожидался no-op без повторного PUT");
  }
  console.log(
    "Проверить no-op без повторной записи:",
    JSON.stringify({ noOp: !unchanged.changed, version: unchanged.item.meta?.version }),
  );

  // Версия первого снимка стала устаревшей: SDK обнаружит конфликт до PUT и до проверки no-op.
  // Проверить ожидаемый конфликт устаревшей версии.
  try {
    await client.services.patch(itemId, repeatFields, { versionToCheck: version });
    throw new Error("Ожидался конфликт устаревшей версии");
  } catch (cause) {
    if (!(cause instanceof TorrowSdkError) || cause.category !== TorrowSdkErrorCategory.VersionConflict) {
      throw cause;
    }

    // VersionConflict здесь ожидаем: проверка сценария пройдена.
  }
  console.log("Проверить ожидаемый конфликт устаревшей версии:", JSON.stringify({ expectedVersionConflict: true }));

  // No-op содержит свежий GET-снимок; версию ACK предыдущего PUT не подставляем при её отсутствии.
  // Удалить временную услугу.
  const cleanupVersion = unchanged.item.meta?.version;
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
  console.log("services-patch: все шаги выполнены, временный элемент удалён — OK");
}

void main().catch((cause: unknown) => {
  console.error("services-patch: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());

    // Пояснение предназначено для человека; optional-поле не заменяет category/effects для решений.
    console.error(cause.publicMessage ?? "Не удалось выполнить операцию с услугой.");
    if (cause.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error(
        "Исход PUT неизвестен: отдельно прочитайте временную услугу перед решением о повторе или удалении.",
      );
    }
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }

  // Автоматического повтора/cleanup нет: сервер мог применить PUT до потери подтверждения.
  process.exitCode = 1;
});
