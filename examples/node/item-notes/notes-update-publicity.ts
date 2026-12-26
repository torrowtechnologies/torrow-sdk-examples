/**
 * Публичность временной заметки: create → get → updatePublicity → get → delete.
 * Проверяет Personal по умолчанию и изменение на Link отдельной операцией с проверкой версии.
 * Сессия — через общий auth helper; после ошибки автоматических retry/cleanup нет.
 */
import {
  NoteType,
  type NoteItemForCreateOrUpdate,
  PublicityType,
  TorrowSdkError,
  TorrowSdkEffectState,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

// Поле publicityType пропущено намеренно: SDK задаёт Personal при создании.
const createDraft: NoteItemForCreateOrUpdate = {
  name: "SDK updatePublicity: временная заметка",
  noteType: NoteType.Html,
  data: "<p>Пример изменения публичности заметки.</p>",
};
const targetPublicity = PublicityType.Link;

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/notes-update-publicity",
  });
  console.log("Открыть сессию: OK");

  // Для учебного сценария берём первый профиль; приложение выбирает профиль по своим правилам.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один профиль пользователя (client.user.profiles.list пустой).");
  }

  // Меняем только собственную временную заметку; ID сохраняем в выводе для разбора возможного отказа.
  const created = await client.notes.create(createDraft, {
    profileId,
  });
  const itemId = created.id;
  if (!itemId) {
    throw new Error("create не вернул ID заметки");
  }
  console.log("Создать временную заметку:", JSON.stringify({ itemId }));

  // GET проверяет исходную публичность и даёт версию снимка, на основании которого принимаем решение.
  const before = await client.notes.get(itemId);
  if (before.publicityType !== PublicityType.Personal) {
    throw new Error("После создания ожидалась публичность Personal.");
  }
  const version = before.meta?.version;
  if (typeof version !== "number" || !Number.isFinite(version)) {
    throw new Error("Для изменения публичности нужна версия заметки из get.");
  }
  console.log(
    "Проверить исходную публичность:",
    JSON.stringify({
      publicityType: before.publicityType,
      version,
    }),
  );

  // Публичность существующего элемента меняем отдельным методом; версия защищает решение по снимку before.
  await client.notes.updatePublicity(itemId, targetPublicity, {
    versionToCheck: version,
    isNeedAnnouncement: false,
  });
  console.log("Изменить публичность через updatePublicity: ответ получен");

  // ACK записи не заменяет чтение: отдельно проверяем фактическое состояние и свежую версию для удаления.
  const after = await client.notes.get(itemId);
  if (after.publicityType !== targetPublicity) {
    throw new Error("После updatePublicity ожидалась публичность Link.");
  }
  const lastVersion = after.meta?.version;
  if (typeof lastVersion !== "number" || !Number.isFinite(lastVersion)) {
    throw new Error("Нет подтверждённой версии для удаления временной заметки.");
  }
  console.log(
    "Подтвердить новую публичность через get:",
    JSON.stringify({
      publicityType: after.publicityType,
      version: lastVersion,
    }),
  );

  // Удаляем после успешных проверок, без каскада и вложенных pinned-элементов, с последней прочитанной версией.
  const deletedCount = await client.notes.delete(itemId, {
    versionToCheck: lastVersion,
    isNeedAnnouncement: false,
  });
  if (deletedCount !== 1) {
    throw new Error("Ожидалось удаление одной временной заметки, удалено: " + deletedCount);
  }
  console.log("Удалить временную заметку:", JSON.stringify({ deletedCount }));
  console.log("notes-update-publicity: Personal → Link подтверждено, временный элемент удалён — OK");
}

void main().catch((cause: unknown) => {
  console.error("notes-update-publicity: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    // Безопасная диагностика SDK не раскрывает токены, исходное тело ответа или полный URL.
    console.error(cause.toJSON());
    console.error(cause.publicMessage ?? "Не удалось выполнить операцию с заметкой.");
    if (cause.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error("Исход записи неизвестен: отдельно прочитайте состояние перед повтором или удалением.");
    }
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }

  // При отказе не повторяем запись и не запускаем cleanup: состояние могло измениться до потери ответа.
  process.exitCode = 1;
});
