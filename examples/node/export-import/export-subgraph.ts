/**
 * Экспорт подграфа — **`client.exportImport.exportSubgraph`**.
 *
 * Сценарий: контакт → заметка → `links.attach` (Pinned) → export → cleanup.
 * OpenAPI: **`POST /api/v1/export`**, тело **`ExportRequest`** (`itemId`, `depth`).
 * Требует аутентифицированную сессию.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 * Payload и `depth` — константы в файле; `id` — из ответов **`create`**.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  NoteType,
  PlacementKind,
  PlacementWriteStatus,
  type ContactItemForCreateOrUpdate,
  type NoteItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const EXPORT_DEPTH = 2;

const contactDraft: ContactItemForCreateOrUpdate = {
  name: "SDK export-subgraph contact",
  firstName: "SDK export-subgraph",
};

const noteDraft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK export-subgraph note",
  data: "<p>Child note attached to contact for exportSubgraph example.</p>",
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
    userAgent: "torrow-sdk-example/82-export-subgraph",
  });

  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let contactId: string | undefined;
  let noteId: string | undefined;
  try {
    const contact = await client.contacts.create(contactDraft, { profileId });
    contactId = contact.id ?? undefined;
    if (!contactId) {
      throw new Error("contacts.create: нет id");
    }
    console.log("create contact:", JSON.stringify(summarizeExampleResult(contact)));

    const note = await client.notes.create(noteDraft, { profileId });
    noteId = note.id ?? undefined;
    if (!noteId) {
      throw new Error("notes.create: нет id");
    }
    console.log("create note:", JSON.stringify(summarizeExampleResult(note)));

    // Прикрепляем заметку к контакту (Pinned), чтобы подграф контакта содержал дочерний элемент и связь.
    const attached = await client.links.attach({
      parentId: contactId,
      childId: noteId,
      kind: PlacementKind.Pinned,
      order: 0,
      alias: "SDK export child",
      tags: ["sdk-example", "export"],
    });
    console.log("links.attach:", JSON.stringify(summarizeExampleResult(attached)));
    if (attached.status !== PlacementWriteStatus.Applied) {
      throw new Error(`links.attach: ожидался Applied, получено ${attached.status}`);
    }

    const graph = await client.exportImport.exportSubgraph({
      itemId: contactId,
      depth: EXPORT_DEPTH,
    });
    console.log(
      JSON.stringify(
        {
          rootId: graph.rootId ?? null,
          exportItemId: contactId,
          depth: EXPORT_DEPTH,
          itemCount: graph.items?.length ?? 0,
          viewCount: graph.views?.length ?? 0,
          timetableCaseCount: graph.timetableCases?.length ?? 0,
          exportedItemIds: (graph.items ?? []).map((i) => i.id ?? null),
        },
        null,
        2,
      ),
    );
  } finally {
    if (noteId) {
      const deletedNote = await client.notes.delete(noteId);
      console.log(`cleanup delete note: removed ${deletedNote} item(s)`);
    }
    if (contactId) {
      const deletedContact = await client.contacts.delete(contactId);
      console.log(`cleanup delete contact: removed ${deletedContact} item(s)`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
