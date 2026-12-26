/**
 * история действий по элементу — create → update → `client.actionHistory.list({ itemIds })`.
 *
 * OpenAPI: `GET /api/v1/actionhistory` (`ActionHistoryListQuery`).
 * На шлюзе **`language` фактически обязателен**; **`itemIds`** — опциональный фильтр
 * по элементам (без него — лента пользователя). Даты — `lmFrom` / `lmTo` (в wire SDK передаёт `lmfrom` / `lmto`).
 *
 * Сценарий: создаём заметку, меняем её, читаем историю по `itemIds` — в ответе
 * должны быть `CreateItem` и `UpdateItem`. Затем cleanup `delete`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { ActionHistoryType, NoteType, type NoteItemForCreateOrUpdate } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const createdNote: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK action-history-list (create)",
  data: "<p>Note for action-history list example.</p>",
};

const updatedNote: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK action-history-list (updated)",
  data: "<p>Updated body — should appear as UpdateItem in history.</p>",
};

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/action-history-list",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  const created = await client.notes.create(createdNote, { profileId });
  const noteId = created.id;
  if (!noteId) {
    throw new Error("create: в ответе нет id заметки");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  const noteToUpdate: NoteItemForCreateOrUpdate = {
    ...created,
    ...updatedNote,
  };
  const updated = await client.notes.update(noteToUpdate, {
    versionToCheck: created.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log("update:", JSON.stringify(summarizeExampleResult(updated)));

  // `language` обязателен на шлюзе; `itemIds` сужает ленту до созданной заметки.
  const list = await client.actionHistory.list({
    itemIds: [noteId],
    language: "ru",
    take: 50,
    skip: 0,
  });
  const types = list.map((e) => e.actionHistoryType ?? null);
  console.log(
    JSON.stringify(
      {
        itemIdPrefix: `${noteId.slice(0, 8)}…`,
        count: list.length,
        types,
        sample: list.slice(0, 10).map((e) => ({
          idPrefix: e.id ? `${e.id.slice(0, 8)}…` : "?",
          actionHistoryType: e.actionHistoryType ?? null,
          state: e.state ?? null,
        })),
      },
      null,
      2,
    ),
  );

  if (list.length === 0) {
    throw new Error("actionHistory.list: пустой ответ при непустом itemIds");
  }
  if (!types.includes(ActionHistoryType.CreateItem)) {
    throw new Error(`ожидался CreateItem в истории, получено: ${types.join(", ") || "(пусто)"}`);
  }
  if (!types.includes(ActionHistoryType.UpdateItem)) {
    throw new Error(`ожидался UpdateItem в истории, получено: ${types.join(", ") || "(пусто)"}`);
  }

  const deletedCount = await client.notes.delete(noteId, {
    versionToCheck: updated.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log(`cleanup delete: removed ${deletedCount} item(s)`);
  console.log("action-history-list: create → update → list(itemIds) — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
