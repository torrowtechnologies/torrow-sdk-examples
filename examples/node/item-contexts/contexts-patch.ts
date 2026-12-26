/**
 * Временный контекст: многополевое изменение, CAS, очистка и no-op.
 * Создаёт и удаляет свой элемент; сессия — через общий auth helper (env только для auth).
 * Сообщения показывают пройденные шаги и итог; при отказе автоматических retry/cleanup нет.
 */
import {
  type ContextItemForCreateOrUpdate,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  TorrowSdkEffectState,
  type ContextItemPatch,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

// Значения сущности задаются литералами; env используется общим helper только для auth.
const fields: ContextItemPatch = {
  name: "SDK patch: обновлённый контекст",
  color: "#224466",
  description: "Описание после patch",
};

const createDraft: ContextItemForCreateOrUpdate = {
  name: "SDK patch (temp)",
  color: "#112233",
  description: "Исходное описание",
};

const clearFields: ContextItemPatch = { description: null };

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/contexts-patch",
  });
  console.log("Открыть сессию: OK");

  // Изолированная временная сущность позволяет проверить запись без изменения рабочих контекстов.
  // Создать временный контекст.
  const created = await client.contexts.create(createDraft);
  if (!created.id) {
    throw new Error("create не вернул ID контекста");
  }
  const itemId = created.id;
  console.log("Создать временный контекст:", JSON.stringify({ itemId }));

  // Прочитать контекст и проверить версию.
  const before = await client.contexts.get(itemId);
  const version = before.meta?.version;
  if (!version) {
    throw new Error("Для явного CAS нужна версия всего контекста");
  }
  console.log("Прочитать контекст и проверить версию:", JSON.stringify({ version }));

  // Внешняя версия защищает решение, принятое на основании before; внутри patch CAS обязателен всегда.
  // Изменить поля с явной проверкой версии.
  const updated = await client.contexts.patch(itemId, fields, { versionToCheck: version });
  console.log(
    "Изменить поля с явной проверкой версии:",
    JSON.stringify({ changed: updated.changed, version: updated.item.meta?.version }),
  );

  // Изображение и прочие пропущенные поля сохраняются; null явно очищает только description.
  // Очистить описание.
  const cleared = await client.contexts.patch(itemId, clearFields);
  if (!updated.item.name) {
    throw new Error("ACK не содержит название контекста");
  }
  console.log("Очистить описание:", JSON.stringify({ changed: cleared.changed }));

  // Проверить no-op без повторной записи.
  const repeatFields: ContextItemPatch = { name: updated.item.name };
  const unchanged = await client.contexts.patch(itemId, repeatFields);

  if (unchanged.changed) {
    throw new Error("Ожидался no-op без повторного PUT");
  }
  console.log(
    "Проверить no-op без повторной записи:",
    JSON.stringify({ noOp: !unchanged.changed, version: unchanged.item.meta?.version }),
  );

  // Удаление тоже использует последнюю подтверждённую версию; отсутствующую версию не подменяем прежней.
  // Удалить временный контекст.
  const lastVersion = unchanged.item.meta?.version;
  if (!lastVersion) {
    throw new Error("Нет подтверждённой версии для безопасного удаления временного контекста");
  }
  const deletedCount = await client.contexts.delete(itemId, {
    versionToCheck: lastVersion,
  });
  if (deletedCount !== 1) {
    throw new Error("Ожидалось удаление одного временного элемента, удалено: " + deletedCount);
  }
  console.log("Удалить временный контекст:", JSON.stringify({ deletedCount }));
  console.log("contexts-patch: все шаги выполнены, временный элемент удалён — OK");
}

void main().catch((cause: unknown) => {
  console.error("contexts-patch: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());

    // Пояснение предназначено для человека; optional-поле не заменяет category/effects для решений.
    console.error(cause.publicMessage ?? "Не удалось выполнить операцию с контекстом.");
    if (cause.category === TorrowSdkErrorCategory.VersionConflict) {
      console.error("Версия изменилась: прочитайте контекст и заново примите решение.");
    }
    if (cause.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error("Исход записи неизвестен: отдельно прочитайте состояние перед повтором или удалением.");
    }
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }

  // Не повторяем запись/cleanup автоматически: временный контекст мог быть изменён до потери ACK.
  process.exitCode = 1;
});
