/**
 * Участие / ссылки: **in-app «вот ссылка»** (`sendLink`) → announcement `SendLinkOfItem`.
 *
 * **Не** меняет participation (нет Offered). Не путать с:
 * - `share` → Offered (`notes-share.ts`);
 * - `getShortUrl` — короткая URL без получателя (`notes-short-url.ts`);
 * - `generateSecurityToken` — внешняя ссылка с правами.
 *
 * Recipient: peer OTP (**`TORROW_PEER_AUTH_ACCOUNT_NAME`** + **`TYPE`**)
 * или **`TORROW_SHARE_READER_PROFILE_ID`**. Peer client не обязателен.
 *
 * Документация: **`docs/guides/participation.md`** §4.
 * Сессия: **`openExampleAuthSession`** / **`openPeerExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import { openExampleAuthSession, openPeerExampleAuthSession } from "../_shared/session-otp-chain.js";
import { NoteType, type NoteItemForCreateOrUpdate } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

/** Как в notes-share: peer OTP profile или TORROW_SHARE_READER_PROFILE_ID. */
async function resolveRecipientProfileId(ownerProfileId: string): Promise<string | undefined> {
  const peerHandle = await openPeerExampleAuthSession({
    userAgent: "torrow-sdk-example/participation-notes-send-link-peer",
  });
  if (peerHandle) {
    const peerProfiles = await peerHandle.client.user.profiles.list();
    const peerProfileId = peerProfiles[0]?.id;
    if (!peerProfileId) {
      throw new Error("Peer session: client.user.profiles.list пустой — создай профиль peer в приложении.");
    }
    if (peerProfileId === ownerProfileId) {
      throw new Error("Peer-сессия указывает на того же пользователя, что и владелец.");
    }

    return peerProfileId;
  }

  const fromEnv = process.env.TORROW_SHARE_READER_PROFILE_ID?.trim();
  if (fromEnv && fromEnv !== ownerProfileId) {
    return fromEnv;
  }

  return undefined;
}

const draft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK participation notes-send-link",
  data: "<p>sendLink → SendLinkOfItem announcement only; no Offered.</p>",
};

async function main(): Promise<void> {
  const { client: ownerClient } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/participation-notes-send-link",
  });

  const ownerProfiles = await ownerClient.user.profiles.list();
  const ownerProfileId = ownerProfiles[0]?.id;
  if (!ownerProfileId) {
    throw new Error(
      "Нужен хотя бы один Профиль владельца (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  const recipientProfileId = await resolveRecipientProfileId(ownerProfileId);
  if (!recipientProfileId) {
    console.log(
      JSON.stringify({
        skip: "sendLink",
        reason:
          "Нужен recipient: TORROW_PEER_AUTH_ACCOUNT_NAME+TYPE и/или TORROW_PEER_TOKEN_FILE, либо TORROW_SHARE_READER_PROFILE_ID.",
      }),
    );
    console.log("participation notes-send-link: skipped (no recipient)");

    return;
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

    // Сервер отправляет ссылку только контакту из личного списка владельца (иначе 500
    // CONTACT_IS_NOT_IN_PERSONAL_LIST): владелец сохраняет профиль получателя в свою карту, как в notes-share.ts.
    await ownerClient.contacts.saveToMindMap(recipientProfileId, { userProfileId: ownerProfileId });
    console.log(
      JSON.stringify({
        action: "ensure-recipient-in-owner-contacts",
        recipientProfileIdPrefix: `${recipientProfileId.slice(0, 8)}…`,
      }),
    );

    // Как notes-share §11 — participation не меняет.
    const sendLinkResp = await ownerClient.notes.sendLink(noteId, {
      profileId: ownerProfileId,
      recipientProfileIdList: [recipientProfileId],
      message: "SDK sendLink (no participation change)",
    });
    console.log(
      JSON.stringify({
        action: "sendLink",
        recipientProfileIdPrefix: `${recipientProfileId.slice(0, 8)}…`,
        result: summarizeExampleResult(sendLinkResp),
        note: "announcement SendLinkOfItem only; Offered not created",
      }),
    );

    console.log("participation notes-send-link: OK");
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
