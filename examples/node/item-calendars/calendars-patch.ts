/**
 * Временный календарь: частичное изменение описания и вида, затем no-op.
 * Создаёт и удаляет свой элемент; сессия — через общий auth helper (env только для auth).
 * Сообщения показывают пройденные шаги и итог; при отказе автоматических retry/cleanup нет.
 */
import {
  type CalendarItemForCreateOrUpdate,
  type CalendarItemPatch,
  TorrowSdkError,
  TorrowSdkEffectState,
  CalendarViewType,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const createDraft: CalendarItemForCreateOrUpdate = {
  name: "SDK calendar patch (temp)",
  calendarViewIndex: CalendarViewType.Day,
};

const fields: CalendarItemPatch = {
  description: "Календарь тестового проекта",
  calendarViewIndex: CalendarViewType.Schedule,
};

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/item-patch-calendars" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Для временного элемента нужен профиль пользователя");
  }
  console.log("Выбрать профиль: OK");

  // Полученный ID относится только к созданной этим запуском временной сущности.
  // Создать временный элемент.
  const created = await client.calendars.create(createDraft, { profileId });
  const itemId = created.id;
  if (!itemId) {
    throw new Error("Create не вернул ID временного элемента");
  }
  console.log("Создать временный элемент:", JSON.stringify({ itemId }));

  // Остальные поля календаря SDK сохранит из внутреннего GET и защитит версией item.
  // Изменить поля: получить ответ patch.
  const result = await client.calendars.patch(itemId, fields);

  // Это серверный ответ; changed означает выполнение PUT, без независимого readback.
  // Повтор того же имени демонстрирует no-op; удаляем только после подтверждённых ответов.
  if (!result.item.name) {
    throw new Error("ACK не содержит имя временного элемента");
  }
  console.log(
    "Изменить поля: получить ответ patch:",
    JSON.stringify({ changed: result.changed, version: result.item.meta?.version }),
  );

  // Проверить no-op без повторной записи.
  const repeatFields: CalendarItemPatch = { name: result.item.name };
  const unchanged = await client.calendars.patch(itemId, repeatFields);
  if (unchanged.changed) {
    throw new Error("Неизменное имя не должно вызывать PUT");
  }
  console.log(
    "Проверить no-op без повторной записи:",
    JSON.stringify({ noOp: !unchanged.changed, version: unchanged.item.meta?.version }),
  );

  // Удалить временный элемент.
  const version = unchanged.item.meta?.version;
  if (!version) {
    throw new Error("Нет подтверждённой версии для удаления временного элемента");
  }
  const deletedCount = await client.calendars.delete(itemId, {
    versionToCheck: version,
  });
  if (deletedCount !== 1) {
    throw new Error("Ожидалось удаление одного временного элемента, удалено: " + deletedCount);
  }
  console.log("Удалить временный элемент:", JSON.stringify({ deletedCount }));
  console.log("calendars: все шаги выполнены, временный элемент удалён — OK");
}

main().catch((error: unknown) => {
  console.error("calendars: выполнение остановлено — FAILED");
  if (error instanceof TorrowSdkError) {
    console.error({ category: error.category, operation: error.operation, effects: error.effects });

    // Пояснение предназначено для человека; optional-поле не заменяет category/effects для решений.
    console.error(error.publicMessage ?? "Не удалось выполнить операцию с календарём.");
    if (error.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      // Не повторять потенциально сохранённый PUT: требуется отдельное чтение состояния.
      console.error("Исход записи неизвестен; автоматический повтор не выполняется.");
    }
  } else {
    console.error(error instanceof Error ? error.message : "Неизвестная ошибка.");
  }
  process.exitCode = 1;
});
