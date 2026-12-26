/**
 * Временная заметка: смена Html на Markdown с сохранением точного текста и no-op.
 * Создаёт и удаляет свой элемент; сессия — через общий auth helper (env только для auth).
 * Сообщения показывают пройденные шаги и итог; при отказе автоматических retry/cleanup нет.
 */
import {
  ImagePreviewSize,
  NoteType,
  type NoteItemForCreateOrUpdate,
  type NoteItemPatch,
  TorrowSdkError,
  TorrowSdkEffectState,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const createDraft: NoteItemForCreateOrUpdate = {
  name: "SDK note patch (temp)",
  noteType: NoteType.Html,
  data: "<p>Исходный текст</p>",
};

const fields: NoteItemPatch = {
  name: "Заметка после patch",
  noteType: NoteType.Markdown,
  data: "# Точный Markdown\n\nПробелы и переносы сохраняются SDK.\n",
  imagePreviewSize: ImagePreviewSize.Hidden,
};

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/item-patch-notes" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Для временного элемента нужен профиль пользователя");
  }
  console.log("Выбрать профиль: OK");

  // Полученный ID относится только к созданной этим запуском временной сущности.
  // Создать временный элемент.
  const created = await client.notes.create(createDraft, { profileId });
  const itemId = created.id;
  if (!itemId) {
    throw new Error("Create не вернул ID временного элемента");
  }
  console.log("Создать временный элемент:", JSON.stringify({ itemId }));

  // SDK читает Full-снимок, сохраняет пропущенные files/image и выполняет один CAS PUT.
  // Изменить поля: получить ответ patch.
  const result = await client.notes.patch(itemId, fields);

  // changed сообщает о выполненном PUT; item — реальный серверный ответ, без readback.
  // Повтор того же имени демонстрирует no-op; удаляем только после подтверждённых ответов.
  if (!result.item.name) {
    throw new Error("ACK не содержит имя временного элемента");
  }
  console.log(
    "Изменить поля: получить ответ patch:",
    JSON.stringify({ changed: result.changed, version: result.item.meta?.version }),
  );

  // Проверить no-op без повторной записи.
  const repeatFields: NoteItemPatch = { name: result.item.name };
  const unchanged = await client.notes.patch(itemId, repeatFields);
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
  const deletedCount = await client.notes.delete(itemId, {
    versionToCheck: version,
  });
  if (deletedCount !== 1) {
    throw new Error("Ожидалось удаление одного временного элемента, удалено: " + deletedCount);
  }
  console.log("Удалить временный элемент:", JSON.stringify({ deletedCount }));
  console.log("notes: все шаги выполнены, временный элемент удалён — OK");
}

main().catch((error: unknown) => {
  console.error("notes: выполнение остановлено — FAILED");
  if (error instanceof TorrowSdkError) {
    console.error({ category: error.category, operation: error.operation, effects: error.effects });

    // Пояснение предназначено для человека; optional-поле не заменяет category/effects для решений.
    console.error(error.publicMessage ?? "Не удалось выполнить операцию с заметкой.");
    if (error.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      // Потеря ответа не доказывает отказ записи: сначала выясните текущее состояние отдельно.
      console.error("Исход записи неизвестен; автоматический повтор не выполняется.");
    }
  } else {
    console.error(error instanceof Error ? error.message : "Неизвестная ошибка.");
  }
  process.exitCode = 1;
});
