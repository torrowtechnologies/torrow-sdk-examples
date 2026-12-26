/**
 * CRUD Markdown-заметки — create → read → update → read → delete с проверкой исходного текста.
 * Сессия: openExampleAuthSession; данные — литералы, профиль — из profiles.list.
 */
import { strict as assert } from "node:assert";
import { NoteType, type NoteItemForCreateOrUpdate } from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const createdNote: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Markdown,
  name: "SDK Markdown CRUD (create)",
  data: "# Markdown note\n\n- Первый пункт\n- Второй пункт  \n  Продолжение\n\n```ts\n  const message = 'Hello';\n```\n",
};

const updatedNote: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Markdown,
  name: "SDK Markdown CRUD (updated)",
  data: "# Updated Markdown note\n\n- **Обновлённый** пункт  \n  Продолжение\n\n```ts\n  const message = 'Updated';\n```\n",
};

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/notes-crud-markdown",
  });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один профиль пользователя.");
  }

  const created = await client.notes.create(createdNote, { profileId });
  const noteId = created.id;
  if (!noteId) {
    throw new Error("create: в ответе нет id заметки");
  }

  try {
    console.log("create:", JSON.stringify(summarizeExampleResult(created)));
    const readAfterCreate = await client.notes.get(noteId);
    assertExampleDraftSubtreeMatchesRead(createdNote, readAfterCreate, { context: "markdown/create" });

    // versionToCheck — версия прочитанной заметки: сервер отклонит запись, если её успели изменить.
    const updated = await client.notes.update(
      { ...readAfterCreate, ...updatedNote },
      { versionToCheck: readAfterCreate.meta?.version ?? undefined, isNeedAnnouncement: false },
    );
    console.log("update:", JSON.stringify(summarizeExampleResult(updated)));
    const readAfterUpdate = await client.notes.get(noteId);
    assertExampleDraftSubtreeMatchesRead(updatedNote, readAfterUpdate, { context: "markdown/update" });
  } finally {
    // Удаляем только созданную этим примером заметку, в том числе после ошибки проверки.
    const deletedCount = await client.notes.delete(noteId, {
      isNeedAnnouncement: false,
    });
    assert.equal(deletedCount, 1, "delete: ожидается удаление одной заметки");
    console.log(`delete: removed ${deletedCount} item(s)`);
  }
  console.log("notes-crud-markdown: create → read → update → read → delete — OK");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
