/**
 * Участие: **ссылка управления** (так же она называется в приложении Torrow).
 *
 * Порядок:
 * 1. owner `notes.generateSecurityToken(noteId, { participantType: ParticipantType.Owner, … })` → `token`;
 * 2. URL = short/long item URL + `?securityToken=…&askAboutAcceptElement=true`;
 * 3. peer `notes.saveToMindMap(noteId, { securityToken, userProfileId })` → **`Accepted` + `Owner`**.
 *
 * Не путать с:
 * - `generateSecurityToken(Reader)` — обычная «получить ссылку» (**`notes-reader-link.ts`**);
 * - `share` → Offered (профиль уже в контактах);
 * - `getShortUrl` / `sendLink` — без securityToken (`notes-short-url.ts` / `notes-send-link.ts`).
 *
 * Полный accept нужен peer OTP:
 * **`TORROW_PEER_AUTH_ACCOUNT_NAME`** + **`TORROW_PEER_AUTH_ACCOUNT_TYPE`**
 * (+ опц. **`TORROW_PEER_TOKEN_FILE`**). Без peer — только выпуск токена/URL (owner-side).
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
  type TorrowClient,
} from "@torrow/sdk-client";
import { logParticipationOutcome, summarizeExampleResult } from "../_shared/log-example-result.js";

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

/** Срок ссылки — 7 суток, как в приложении Torrow. */
const CONTROL_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;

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

/**
 * Адрес элемента с параметрами `securityToken` и `askAboutAcceptElement=true` (спросить, принять ли элемент).
 * Собираем его из `getShortUrl` + query (fallback: path).
 */
function buildControlLinkUrl(baseItemUrl: string | undefined, noteId: string, token: string): string {
  const base =
    typeof baseItemUrl === "string" && baseItemUrl.trim() ? baseItemUrl.trim() : `https://torrow.net/item/${noteId}`;
  try {
    const url = new URL(base);
    url.searchParams.set("securityToken", token);
    url.searchParams.set("askAboutAcceptElement", "true");

    return url.toString();
  } catch {
    const sep = base.includes("?") ? "&" : "?";

    return `${base}${sep}securityToken=${encodeURIComponent(token)}&askAboutAcceptElement=true`;
  }
}

async function openPeerClient(): Promise<{ peerClient: TorrowClient; peerProfileId: string } | null> {
  const peerHandle = await openPeerExampleAuthSession({
    userAgent: "torrow-sdk-example/participation-notes-control-link-peer",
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

const draft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK participation notes-control-link",
  data: "<p>Control link: generateSecurityToken(Owner) → saveToMindMap({ securityToken }).</p>",
};

async function main(): Promise<void> {
  const { client: ownerClient } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/participation-notes-control-link",
  });

  const ownerProfiles = await ownerClient.user.profiles.list();
  const ownerProfileId = ownerProfiles[0]?.id;
  if (!ownerProfileId) {
    throw new Error(
      "Нужен хотя бы один Профиль владельца (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  const peer = await openPeerClient();
  if (peer && peer.peerProfileId === ownerProfileId) {
    throw new Error("Peer-сессия указывает на того же пользователя, что и владелец.");
  }

  let noteId: string | undefined;
  try {
    // 1. Personal-заметка владельца (UI: getControlLink только для Owner).
    const created = await ownerClient.notes.create(draft, {
      profileId: ownerProfileId,
    });
    noteId = created.id ?? undefined;
    if (!noteId) {
      throw new Error("notes.create: нет id");
    }
    console.log("create:", JSON.stringify(summarizeExampleResult(created)));

    // 2. Токен ссылки управления: те же роли, что в приложении Torrow.
    const tokenResp = await ownerClient.notes.generateSecurityToken(noteId, {
      expiresAt: new Date(Date.now() + CONTROL_LINK_TTL_MS),
      participantType: ParticipantType.Owner,
      participantState: ParticipantState.Accepted,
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
    const token = tokenResp.token?.trim() ?? "";
    if (!token) {
      throw new Error("generateSecurityToken(Owner): пустой token");
    }

    let shortUrl: string | undefined;
    try {
      const su = await ownerClient.notes.getShortUrl(noteId);
      shortUrl = typeof su === "string" ? su.trim() : undefined;
    } catch {
      // shorturl может быть stub — URL всё равно соберём с fallback path.
    }

    const controlUrl = buildControlLinkUrl(shortUrl, noteId, token);
    console.log(
      JSON.stringify({
        action: "generateSecurityToken(Owner/getControlLink)",
        tokenChars: token.length,
        tokenPrefix: `${token.slice(0, 8)}…`,
        controlUrlChars: controlUrl.length,
        controlUrlPrefix: `${controlUrl.slice(0, 72)}${controlUrl.length > 72 ? "…" : ""}`,
        expiresInDays: 7,
      }),
    );

    if (peer) {
      // 3. Peer «принимает» ссылку управления (UI: askAboutAcceptElement → Save).
      const saved = await peer.peerClient.notes.saveToMindMap(noteId, {
        userProfileId: peer.peerProfileId,
        securityToken: token,
      });
      logParticipationOutcome("saveToMindMap(securityToken/Owner)", saved);

      const after = await ownerClient.notes.listParticipants(noteId, { take: 20 });
      summarizeParticipants("after-control-link-save", after);

      const peerRow = after.find((p: ParticipantView) => p.participation?.profileId === peer.peerProfileId);
      if (!peerRow) {
        throw new Error("после saveToMindMap с control-token peer не в listParticipants");
      }
      if (peerRow.participation?.participantType !== ParticipantType.Owner) {
        throw new Error(`ожидали participantType=Owner, получили ${peerRow.participation?.participantType ?? "null"}`);
      }
      if (peerRow.participation?.participantState !== ParticipantState.Accepted) {
        throw new Error(
          `ожидали participantState=Accepted, получили ${peerRow.participation?.participantState ?? "null"}`,
        );
      }
    } else {
      console.log(
        JSON.stringify({
          skip: "saveToMindMap(securityToken)",
          reason:
            "Нужен peer: TORROW_PEER_AUTH_ACCOUNT_NAME+TYPE и/или TORROW_PEER_TOKEN_FILE. Owner-side: токен/URL уже выпущены.",
        }),
      );
    }

    console.log("participation notes-control-link: OK");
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
