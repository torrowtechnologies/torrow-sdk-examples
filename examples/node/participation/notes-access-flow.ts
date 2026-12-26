/**
 * Участие: **запрос доступа** и **открытое сохранение** (не путать с `share`).
 *
 * A) Personal item: peer `requestAccess` → **`Requested`** (owner: announcement RequestAccessToItem)
 *    → owner `grantAccess` → **`Accepted`** (или `declineAccess` → **`Declined`**).
 *    Requester может `revokeAccessRequest` → **`Revoked`**.
 *
 * B) `PublicityType` **Link** / **PublicAvailable**: peer `saveToMindMap` без одобрения владельца
 *    → сразу **`Accepted`**; owner может получить announcement о новом участнике.
 *
 * Владелец **не** может `requestAccess` / бессмысленный `grantAccess` на себя.
 * Нужен peer OTP: **`TORROW_PEER_AUTH_ACCOUNT_NAME`** + **`TORROW_PEER_AUTH_ACCOUNT_TYPE`**
 * (+ опц. **`TORROW_PEER_TOKEN_FILE`**), иначе owner-side demo publicity/links.
 *
 * Документация: **`docs/guides/participation.md`**.
 * Сессия: **`openExampleAuthSession`** / **`openPeerExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import { openExampleAuthSession, openPeerExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  ParticipantState,
  NoteType,
  PublicityType,
  type NoteItemForCreateOrUpdate,
  type ParticipantView,
  type TorrowClient,
} from "@torrow/sdk-client";
import { logParticipationOutcome, summarizeExampleResult } from "../_shared/log-example-result.js";

function summarizeParticipants(label: string, rows: ParticipantView[]): void {
  console.log(
    JSON.stringify({
      phase: label,
      count: rows.length,
      sample: rows.slice(0, 8).map((p) => ({
        profileIdPrefix: p.participation?.profileId ? `${p.participation.profileId.slice(0, 8)}…` : null,
        state: p.participation?.participantState ?? null,
        type: p.participation?.participantType ?? null,
      })),
    }),
  );
}

async function openPeerClient(): Promise<{ peerClient: TorrowClient; peerProfileId: string } | null> {
  const peerHandle = await openPeerExampleAuthSession({
    userAgent: "torrow-sdk-example/participation-notes-access-flow-peer",
  });
  if (!peerHandle) {
    return null;
  }

  const peerProfiles = await peerHandle.client.user.profiles.list();
  const peerProfileId = peerProfiles[0]?.id;
  if (!peerProfileId) {
    throw new Error("Peer session: client.user.profiles.list пустой — создай профиль peer в приложении.");
  }

  return { peerClient: peerHandle.client, peerProfileId };
}

const grantDraft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK participation access-flow (grant)",
  data: "<p>requestAccess → Requested → grantAccess → Accepted.</p>",
};

const declineDraft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK participation access-flow (decline)",
  data: "<p>requestAccess → Requested → declineAccess → Declined.</p>",
};

const openDraft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK participation access-flow (link-save)",
  data: "<p>Publicity Link → peer saveToMindMap → Accepted без grant.</p>",
};

async function main(): Promise<void> {
  // Auth владельца (TORROW_TOKEN_FILE).
  const { client: ownerClient } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/participation-notes-access-flow",
  });

  // 1. Профиль владельца.
  const ownerProfiles = await ownerClient.user.profiles.list();
  const ownerProfileId = ownerProfiles[0]?.id;
  if (!ownerProfileId) {
    throw new Error(
      "Нужен хотя бы один Профиль владельца (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  const peer = await openPeerClient();
  if (peer && peer.peerProfileId === ownerProfileId) {
    throw new Error("TORROW_PEER_TOKEN_FILE указывает на того же пользователя, что и владелец.");
  }

  const noteIds: string[] = [];
  try {
    // ——— A. requestAccess → grantAccess ———
    // 2. Personal-заметка (по умолчанию закрытая): без invite/open peer не может просто сохранить.
    const grantNote = await ownerClient.notes.create(grantDraft, {
      profileId: ownerProfileId,
    });
    const grantNoteId = grantNote.id;
    if (!grantNoteId) {
      throw new Error("notes.create(grant): нет id");
    }
    noteIds.push(grantNoteId);
    console.log("create grant-note:", JSON.stringify(summarizeExampleResult(grantNote)));

    if (peer) {
      // 3. Peer запрашивает доступ → Requested; owner видит в participants и в announcements.
      const requested = await peer.peerClient.notes.requestAccess(grantNoteId, peer.peerProfileId, {
        userMessage: "SDK example requestAccess",
      });
      logParticipationOutcome("requestAccess", requested);

      const requestedList = await ownerClient.notes.listParticipants(grantNoteId, {
        participantStateList: [ParticipantState.Requested],
        take: 20,
      });
      summarizeParticipants("after-requestAccess-Requested", requestedList);

      // 4. Владелец предоставляет доступ → Accepted + announcement GrantAccessToItem у peer.
      const granted = await ownerClient.notes.grantAccess(grantNoteId, [peer.peerProfileId]);
      logParticipationOutcome("grantAccess", granted);

      const acceptedList = await ownerClient.notes.listParticipants(grantNoteId, {
        participantStateList: [ParticipantState.Accepted],
        take: 20,
      });
      summarizeParticipants("after-grantAccess-Accepted", acceptedList);
    } else {
      console.log(
        JSON.stringify({
          skip: "requestAccess/grantAccess",
          reason:
            "Задай TORROW_PEER_AUTH_ACCOUNT_NAME + TORROW_PEER_AUTH_ACCOUNT_TYPE (и опц. TORROW_PEER_TOKEN_FILE).",
        }),
      );
    }

    // ——— A2. requestAccess → declineAccess ———
    // 5. Вторая заметка: отказ в доступе → Declined (не grant на себя!).
    const declineNote = await ownerClient.notes.create(declineDraft, {
      profileId: ownerProfileId,
    });
    const declineNoteId = declineNote.id;
    if (!declineNoteId) {
      throw new Error("notes.create(decline): нет id");
    }
    noteIds.push(declineNoteId);
    console.log("create decline-note:", JSON.stringify(summarizeExampleResult(declineNote)));

    if (peer) {
      await peer.peerClient.notes.requestAccess(declineNoteId, peer.peerProfileId, {
        userMessage: "SDK example requestAccess (will decline)",
      });

      // 6. Владелец отказывает → Declined + announcement DeclineAccessToItem.
      const declined = await ownerClient.notes.declineAccess(declineNoteId, [peer.peerProfileId], {
        userMessage: "SDK declineAccess",
      });
      logParticipationOutcome("declineAccess", declined);

      const declinedList = await ownerClient.notes.listParticipants(declineNoteId, {
        participantStateList: [ParticipantState.Declined],
        take: 20,
      });
      summarizeParticipants("after-declineAccess-Declined", declinedList);

      // Альтернатива: peer.revokeAccessRequest(declineNoteId) до решения владельца → Revoked.
    }

    // ——— B. Link / PublicAvailable → save без одобрения ———
    // 7. Заметка с publicity Link: peer может открыть по ссылке и сохранить в личный список.
    const openNote = await ownerClient.notes.create(openDraft, {
      profileId: ownerProfileId,
    });
    const openNoteId = openNote.id;
    if (!openNoteId) {
      throw new Error("notes.create(open): нет id");
    }
    noteIds.push(openNoteId);
    console.log("create link-note:", JSON.stringify(summarizeExampleResult(openNote)));

    // 8. Меняем publicity на Link (в приложении — «по ссылке»). PublicAvailable — тоже открытое сохранение.
    await ownerClient.notes.updatePublicity(openNoteId, PublicityType.Link);
    console.log(JSON.stringify({ action: "updatePublicity", publicityType: PublicityType.Link }));

    if (peer) {
      // 9. Peer сохраняет в mind map / личный список → Accepted без grantAccess.
      const saved = await peer.peerClient.notes.saveToMindMap(openNoteId, {
        userProfileId: peer.peerProfileId,
      });
      logParticipationOutcome("saveToMindMap(open-link)", saved);

      const afterSave = await ownerClient.notes.listParticipants(openNoteId, {
        participantStateList: [ParticipantState.Accepted],
        take: 20,
      });
      summarizeParticipants("after-open-save-Accepted", afterSave);
    } else {
      // Owner-side: короткая URL + securityToken Reader — как «поделиться ссылкой» без peer-сессии.
      const shortUrl = await ownerClient.notes.getShortUrl(openNoteId);
      console.log(
        JSON.stringify({
          action: "getShortUrl(link-note)",
          urlChars: typeof shortUrl === "string" ? shortUrl.length : 0,
          skipSave: "нужен peer OTP (TORROW_PEER_AUTH_ACCOUNT_*) для saveToMindMap",
        }),
      );
    }

    console.log("participation notes-access-flow: OK");
  } finally {
    // 10. Cleanup всех созданных заметок.
    for (const id of noteIds) {
      const deletedCount = await ownerClient.notes.delete(id);
      console.log(`cleanup delete note ${id.slice(0, 8)}…: removed ${deletedCount} item(s)`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
