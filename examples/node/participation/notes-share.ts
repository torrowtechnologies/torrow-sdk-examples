/**
 * Участие: владелец **делится** заметкой (`share`) → invitee становится участником со state **`Offered`**.
 *
 * Дальше:
 * - invitee **принимает** = `saveToMindMap` → **`Accepted`** (отдельного acceptOffer API нет);
 * - invitee **отклоняет** = `rejectOffer` → **`Rejected`**;
 * - владелец **отзывает** = `revokeOffer` → **`Revoked`**.
 * Invitee получает announcement **`ShareItem`**.
 *
 * **Предусловие share:** профиль invitee уже в личном списке владельца
 * (`CONTACT_IS_NOT_IN_PERSONAL_LIST` иначе). Пример: owner
 * `contacts.saveToMindMap(peerProfileId)` → затем `notes.share`.
 *
 * Отдельно (§4 «Ссылки вне Torrow», не `share`) — dedicated примеры:
 * - Reader link — **`notes-reader-link.ts`**;
 * - Owner control link — **`notes-control-link.ts`**;
 * - `getShortUrl` — **`notes-short-url.ts`**;
 * - `sendLink` — **`notes-send-link.ts`**;
 * Ниже — краткий demo тех же вызовов.
 *
 * Полный accept/reject нужен второй аккаунт (OTP peer):
 * - **`TORROW_PEER_AUTH_ACCOUNT_NAME`** + **`TORROW_PEER_AUTH_ACCOUNT_TYPE`** (+ опц. **`TORROW_PEER_TOKEN_FILE`**),
 * - или только **`TORROW_SHARE_READER_PROFILE_ID`** (owner-side: share → Offered → revokeOffer;
 *   этот profileId уже должен быть в контактах владельца).
 *
 * Документация: **`docs/guides/participation.md`**.
 * Сессия: **`openExampleAuthSession`** / **`openPeerExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import { openExampleAuthSession, openPeerExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  ParticipantState,
  ParticipantType,
  NoteType,
  type NoteItemForCreateOrUpdate,
  type ParticipantView,
  type ParticipationResp,
  type TorrowClient,
} from "@torrow/sdk-client";
import {
  logParticipationOutcome,
  summarizeExampleResult,
  summarizeFailedToParticipate,
} from "../_shared/log-example-result.js";

/** Серверная причина отказа share при отсутствии личной связи с контактом. */
const PERSONAL_LIST_CONTACT_ERROR_NAME = "CONTACT_IS_NOT_IN_PERSONAL_LIST";

/** Числовые роли сервера для `roleIdList`: Unauthenticated=0, Owner=2, Editor=3, Reader=4, PotentialReader=5, PublicReader=6, Manager=7. */
const ROLE = {
  Unauthenticated: 0,
  Owner: 2,
  Editor: 3,
  Reader: 4,
  PotentialReader: 5,
  PublicReader: 6,
  Manager: 7,
} as const;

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

/** Сервер `ShareItem` требует personal link владельца → profileId invitee. */
async function ensurePeerContactInOwnerList(
  ownerClient: TorrowClient,
  ownerProfileId: string,
  peerProfileId: string,
): Promise<void> {
  await ownerClient.contacts.saveToMindMap(peerProfileId, {
    userProfileId: ownerProfileId,
  });
  console.log(
    JSON.stringify({
      action: "ensure-peer-in-owner-contacts",
      via: "owner.contacts.saveToMindMap(peerProfileId)",
      peerProfileIdPrefix: `${peerProfileId.slice(0, 8)}…`,
    }),
  );
}

function assertShareOk(shareResult: ParticipationResp, peerProfileId: string): void {
  const failed = shareResult.failedToParticipate ?? [];
  if (failed.length === 0) {
    return;
  }

  const summarized = summarizeFailedToParticipate(failed);
  const names = summarized.map((f) => (f as { errorName?: string | null }).errorName).filter(Boolean);
  const hint = names.includes(PERSONAL_LIST_CONTACT_ERROR_NAME)
    ? "Сначала owner.contacts.saveToMindMap(peerProfileId), потом share."
    : "Смотри failedToParticipate.";

  throw new Error(`notes.share failed for ${peerProfileId.slice(0, 8)}…: ${JSON.stringify(summarized)}. ${hint}`);
}

async function resolvePeer(ownerProfileId: string): Promise<{ peerClient?: TorrowClient; peerProfileId?: string }> {
  // 1b. Peer OTP / peer token file → полный accept.
  const peerHandle = await openPeerExampleAuthSession({
    userAgent: "torrow-sdk-example/participation-notes-share-peer",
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

    return { peerClient: peerHandle.client, peerProfileId };
  }

  // 1c. Только profileId peer (owner-side демо без accept).
  const fromEnv = process.env.TORROW_SHARE_READER_PROFILE_ID?.trim();
  if (fromEnv && fromEnv !== ownerProfileId) {
    return { peerProfileId: fromEnv };
  }

  return {};
}

const draft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK participation notes-share",
  data: "<p>Demo share → Offered → accept|revoke; плюс securityToken / shortUrl / sendLink.</p>",
};

async function main(): Promise<void> {
  // Auth владельца:
  // - FileTokenStorage (TORROW_TOKEN_FILE) + опционально app Basic / OTP
  // - готовый client с Bearer
  const { client: ownerClient } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/participation-notes-share",
  });

  // 1. Профиль владельца (нужен для create + ShareItemReq.userProfileId).
  const ownerProfiles = await ownerClient.user.profiles.list();
  const ownerProfileId = ownerProfiles[0]?.id;
  if (!ownerProfileId) {
    throw new Error(
      "Нужен хотя бы один Профиль владельца (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  const { peerClient, peerProfileId } = await resolvePeer(ownerProfileId);
  if (!peerProfileId) {
    console.log(
      JSON.stringify({
        skip: "share",
        reason:
          "Нужен peer: TORROW_PEER_AUTH_ACCOUNT_NAME+TYPE (OTP) и/или TORROW_PEER_TOKEN_FILE, либо TORROW_SHARE_READER_PROFILE_ID. На себя share не делаем.",
      }),
    );
    console.log("participation notes-share: skipped (no peer)");

    return;
  }

  let noteId: string | undefined;
  try {
    // 2. Создаём Personal-заметку — владелец сразу Accepted/Owner в participants.
    const created = await ownerClient.notes.create(draft, {
      profileId: ownerProfileId,
    });
    noteId = created.id ?? undefined;
    if (!noteId) {
      throw new Error("notes.create: нет id");
    }
    console.log("create:", JSON.stringify(summarizeExampleResult(created)));

    // 3. Список участников до share — ожидаем Owner.
    const before = await ownerClient.notes.listParticipants(noteId, { take: 20 });
    summarizeParticipants("before-share", before);
    if (!before.some((p) => p.participation?.participantType === ParticipantType.Owner)) {
      throw new Error("listParticipants: ожидался Owner после create");
    }

    // 3b. Peer-профиль в контактах владельца (иначе share → CONTACT_IS_NOT_IN_PERSONAL_LIST).
    await ensurePeerContactInOwnerList(ownerClient, ownerProfileId, peerProfileId);

    // 4. Владелец приглашает peer как Reader → state Offered + announcement ShareItem у peer.
    const shareResult = await ownerClient.notes.share(noteId, {
      userProfileId: ownerProfileId,
      readerProfileIdList: [peerProfileId],
      participantType: ParticipantType.Reader,
      userMessage: "SDK example share (invite)",
    });
    logParticipationOutcome("share", shareResult);
    assertShareOk(shareResult, peerProfileId);

    // 5. Статус Offered виден в списке участников (UI: «Waiting»).
    const offered = await ownerClient.notes.listParticipants(noteId, {
      participantStateList: [ParticipantState.Offered],
      take: 20,
    });
    summarizeParticipants("after-share-Offered", offered);
    if (!offered.some((p) => p.participation?.profileId === peerProfileId)) {
      throw new Error("после share peer не в Offered — неожиданно (share без failedToParticipate, но list пуст)");
    }

    if (peerClient) {
      // 6a. Peer принимает приглашение = сохранить в личный список (как кнопка Save в announcement).
      const accepted = await peerClient.notes.saveToMindMap(noteId, {
        userProfileId: peerProfileId,
      });
      logParticipationOutcome("saveToMindMap(accept-offer)", accepted);

      const afterAccept = await ownerClient.notes.listParticipants(noteId, {
        participantStateList: [ParticipantState.Accepted],
        take: 20,
      });
      summarizeParticipants("after-accept-Accepted", afterAccept);

      // Альтернатива reject (не вызываем после accept): peerClient.notes.rejectOffer(noteId, peerProfileId)
    } else {
      // 6b. Без peer-сессии: владелец отзывает приглашение (как «Revoke access» в UI).
      const revoked = await ownerClient.notes.revokeOffer(noteId, [peerProfileId]);
      logParticipationOutcome("revokeOffer", revoked);

      const afterRevoke = await ownerClient.notes.listParticipants(noteId, {
        participantStateList: [ParticipantState.Revoked],
        take: 20,
      });
      summarizeParticipants("after-revoke-Revoked", afterRevoke);
    }

    // 7. Внешняя ссылка Reader — полный флоу: notes-reader-link.ts.
    const readerToken = await ownerClient.notes.generateSecurityToken(noteId, {
      participantType: ParticipantType.Reader,
      participantState: ParticipantState.Accepted,
      roleIdList: [ROLE.Reader, ROLE.PublicReader, ROLE.PotentialReader, ROLE.Unauthenticated],
    });
    console.log(
      JSON.stringify({
        action: "generateSecurityToken(Reader)",
        hasToken: Boolean(readerToken.token),
        hint: "полный сценарий: participation/notes-reader-link.ts",
      }),
    );

    // 8. Ссылка управления Owner — полный флоу: notes-control-link.ts.
    const ownerToken = await ownerClient.notes.generateSecurityToken(noteId, {
      participantType: ParticipantType.Owner,
      participantState: ParticipantState.Accepted,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      roleIdList: [
        ROLE.Owner,
        ROLE.Editor,
        ROLE.Reader,
        ROLE.PublicReader,
        ROLE.PotentialReader,
        ROLE.Manager,
        ROLE.Unauthenticated,
      ],
    });
    console.log(
      JSON.stringify({
        action: "generateSecurityToken(Owner/getControlLink)",
        hasToken: Boolean(ownerToken.token),
        hint: "полный сценарий: participation/notes-control-link.ts",
      }),
    );

    // 9. Короткая URL элемента — dedicated: notes-short-url.ts.
    const shortUrl = await ownerClient.notes.getShortUrl(noteId);
    console.log(
      JSON.stringify({
        action: "getShortUrl",
        urlChars: typeof shortUrl === "string" ? shortUrl.length : 0,
        urlPrefix: typeof shortUrl === "string" ? `${shortUrl.slice(0, 48)}…` : null,
        hint: "полный сценарий: participation/notes-short-url.ts",
      }),
    );

    // 10. sendLink — dedicated: notes-send-link.ts (announcement only, Offered не создаёт).
    if (peerProfileId) {
      const sendLinkResp = await ownerClient.notes.sendLink(noteId, {
        profileId: ownerProfileId,
        recipientProfileIdList: [peerProfileId],
        message: "SDK sendLink (no participation change)",
      });
      console.log(
        JSON.stringify({
          action: "sendLink",
          result: summarizeExampleResult(sendLinkResp),
          hint: "полный сценарий: participation/notes-send-link.ts",
        }),
      );
    }

    console.log("participation notes-share: OK");
  } finally {
    // 11. Cleanup.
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
