/**
 * Участие / ссылки: **короткая URL элемента** (`getShortUrl`).
 *
 * Не меняет participation. Не путать с:
 * - `sendLink` — in-app announcement другому профилю (`notes-send-link.ts`);
 * - `generateSecurityToken` — внешняя ссылка с правами (`notes-reader-link.ts` / `notes-control-link.ts`).
 *
 * Документация: **`docs/guides/participation.md`** §4.
 * Сессия: **`openExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { NoteType, type NoteItemForCreateOrUpdate } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const draft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK participation notes-short-url",
  data: "<p>getShortUrl only — no participation change.</p>",
};

async function main(): Promise<void> {
  const { client: ownerClient } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/participation-notes-short-url",
  });

  const ownerProfiles = await ownerClient.user.profiles.list();
  const ownerProfileId = ownerProfiles[0]?.id;
  if (!ownerProfileId) {
    throw new Error(
      "Нужен хотя бы один Профиль владельца (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let noteId: string | undefined;
  try {
    const created = await ownerClient.notes.create(draft, {
      profileId: ownerProfileId,
    });
    noteId = created.id ?? undefined;
    if (!noteId) {
      throw new Error("notes.create: нет id");
    }
    console.log("create:", JSON.stringify(summarizeExampleResult(created)));

    const shortUrl = await ownerClient.notes.getShortUrl(noteId);
    console.log(
      JSON.stringify({
        action: "getShortUrl",
        urlChars: typeof shortUrl === "string" ? shortUrl.length : 0,
        urlPrefix: typeof shortUrl === "string" ? `${shortUrl.slice(0, 48)}…` : null,
      }),
    );

    console.log("participation notes-short-url: OK");
  } finally {
    if (noteId) {
      const deletedCount = await ownerClient.notes.delete(noteId);
      console.log(`cleanup delete note: removed ${deletedCount} item(s)`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
