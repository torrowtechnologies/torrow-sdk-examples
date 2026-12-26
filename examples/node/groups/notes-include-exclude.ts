/**
 * Группы (общий item-слой): контейнер + два member → `setGroup` → `groups.include` →
 * `search.notes({ groupIds })` (по токену находит только одного) → `groups.exclude` → cleanup.
 *
 * Важно (как в приложении Torrow):
 * - **`listGroups`** (`GET …/group/list`) — список **групп родительского элемента,
 *   доступных для включения дочерних элементов**; не члены группы.
 *   Не используй его для проверки include.
 * - **Члены группы** — только через **`client.search.notes({ groupIds })`**
 *   (`SearchInGroup` / `NoteViewBusinessService.search(..., [groupId])`).
 * - После `groups.include` индекс обновляется асинхронно — нужна пауза
 *   (`SEARCH_INDEX_DELAY_MS`) перед search.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP)
 * (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { ParticipantType, NoteType, type NoteItemForCreateOrUpdate, type NoteView } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

/** Пауза после include/exclude, чтобы сервер успел обновить поисковый индекс группы. */
const SEARCH_INDEX_DELAY_MS = 3000;

const GROUP_NOTE_NAME = "SDK groups notes (group)";
/** Уникальный токен — только у member A; search по нему не должен вернуть B. */
const MEMBER_SEARCH_TOKEN = "SDK-groups-alpha-unique";
const MEMBER_A_NAME = `SDK groups notes (member A ${MEMBER_SEARCH_TOKEN})`;
const MEMBER_B_NAME = "SDK groups notes (member B omega)";
const MEMBER_COMMON_PREFIX = "SDK groups notes (member";

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function noteViewId(hit: NoteView): string | undefined {
  return hit.masterItemId ?? hit.itemObject?.id ?? undefined;
}

function assertIncludeSuccess(label: string, resp: unknown): void {
  const r = resp as { includeResp?: { success?: boolean } };
  if (r.includeResp?.success !== true) {
    throw new Error(`${label}: ожидался includeResp.success=true, got ${JSON.stringify(resp)}`);
  }
}

function assertExcludeSuccess(label: string, resp: unknown): void {
  const r = resp as { success?: boolean; excludeResp?: { success?: boolean } };
  const ok = r.success === true || r.excludeResp?.success === true;
  if (!ok) {
    throw new Error(`${label}: ожидался success=true, got ${JSON.stringify(resp)}`);
  }
}

function assertMemberInSearch(label: string, hits: NoteView[], memberId: string): void {
  if (!hits.some((h) => noteViewId(h) === memberId)) {
    throw new Error(`${label}: member ${memberId} не найден (ids=${hits.map((h) => noteViewId(h) ?? "?").join(",")})`);
  }
}

function assertSearchHitsExactly(label: string, hits: NoteView[], expectedId: string, unexpectedId: string): void {
  const hitIds = hits.map((h) => noteViewId(h)).filter((id): id is string => !!id);
  if (!hitIds.includes(expectedId)) {
    throw new Error(`${label}: ожидался ${expectedId}, hitIds=${hitIds.join(",")}`);
  }
  if (hitIds.includes(unexpectedId)) {
    throw new Error(`${label}: не должен находиться ${unexpectedId}, hitIds=${hitIds.join(",")}`);
  }
}

const groupDraft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: GROUP_NOTE_NAME,
  data: "<p>Group container note.</p>",
};

const memberADraft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: MEMBER_A_NAME,
  data: "<p>Member A — searchable by unique token.</p>",
};

const memberBDraft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: MEMBER_B_NAME,
  data: "<p>Member B — in group, must not match search token.</p>",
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
    userAgent: "torrow-sdk-example/groups-notes-include-exclude",
  });

  // 1. Профиль — нужен для create заметок.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let groupNoteId: string | undefined;
  let memberAId: string | undefined;
  let memberBId: string | undefined;
  try {
    // 2. Заметка-контейнер группы.
    const groupNote = await client.notes.create(groupDraft, { profileId });
    groupNoteId = groupNote.id ?? undefined;
    if (!groupNoteId) {
      throw new Error("notes.create (group): нет id");
    }
    console.log("create group note:", JSON.stringify(summarizeExampleResult(groupNote)));

    // 3. Два члена: у A уникальный токен для search, у B — другой текст.
    const memberA = await client.notes.create(memberADraft, { profileId });
    memberAId = memberA.id ?? undefined;
    if (!memberAId) {
      throw new Error("notes.create (member A): нет id");
    }
    console.log("create member A:", JSON.stringify(summarizeExampleResult(memberA)));

    const memberB = await client.notes.create(memberBDraft, { profileId });
    memberBId = memberB.id ?? undefined;
    if (!memberBId) {
      throw new Error("notes.create (member B): нет id");
    }
    console.log("create member B:", JSON.stringify(summarizeExampleResult(memberB)));

    // 4. Превратить контейнер в группу (роли include / read / search / update).
    const asGroup = await client.notes.setGroup(groupNoteId, {
      rolesToInclude: [ParticipantType.Owner, ParticipantType.Editor, ParticipantType.Reader],
      rolesToReadItems: [ParticipantType.Owner, ParticipantType.Editor, ParticipantType.Reader],
      rolesToSearchItems: [ParticipantType.Owner, ParticipantType.Editor, ParticipantType.Reader],
      rolesToUpdateItems: [ParticipantType.Owner, ParticipantType.Editor],
      rolesToReadSubscribers: [ParticipantType.Owner, ParticipantType.Editor],
      rolesToSearchSubscribers: [ParticipantType.Owner, ParticipantType.Editor],
    });
    console.log("setGroup:", JSON.stringify(summarizeExampleResult(asGroup), null, 2));

    // 5. Включить обоих members в группу.
    const includeResp = await client.groups.include({
      groupIds: [groupNoteId],
      itemPropertiesList: [
        { itemId: memberAId, order: 0 },
        { itemId: memberBId, order: 1 },
      ],
      recursive: false,
    });
    console.log("groups.include:", JSON.stringify(summarizeExampleResult(includeResp)));
    assertIncludeSuccess("groups.include", includeResp);

    // 6. Пауза: поисковый индекс по группе обновляется асинхронно.
    console.log(`wait ${SEARCH_INDEX_DELAY_MS}ms for search index…`);
    await sleepMs(SEARCH_INDEX_DELAY_MS);

    // 7. Оба member — search по общему префиксу имени + groupIds.
    // Ответ — страница { items, hasMore }: в группе два члена, страницы в 20 хватает.
    const { items: bothHits } = await client.search.notes({
      text: MEMBER_COMMON_PREFIX,
      groupIds: [groupNoteId],
      take: 20,
      skip: 0,
    });
    console.log(
      "search.notes (both members):",
      JSON.stringify({
        count: bothHits.length,
        ids: bothHits.map((h) => noteViewId(h) ?? null),
        names: bothHits.map((h) => h.name ?? null),
      }),
    );
    assertMemberInSearch("search both after include", bothHits, memberAId);
    assertMemberInSearch("search both after include", bothHits, memberBId);

    // 8. Поиск по уникальному токену A — в выдаче только A.
    const { items: searchHits } = await client.search.notes({
      text: MEMBER_SEARCH_TOKEN,
      groupIds: [groupNoteId],
      take: 20,
      skip: 0,
    });
    console.log(
      "search.notes (token A only):",
      JSON.stringify({
        text: MEMBER_SEARCH_TOKEN,
        groupId: groupNoteId,
        count: searchHits.length,
        ids: searchHits.map((h) => noteViewId(h) ?? null),
        names: searchHits.map((h) => h.name ?? null),
      }),
    );
    assertSearchHitsExactly("search.notes after include", searchHits, memberAId, memberBId);

    // 9. Исключить обоих members из группы.
    const excludeResp = await client.groups.exclude({
      groupIds: [groupNoteId],
      itemIds: [memberAId, memberBId],
    });
    console.log("groups.exclude:", JSON.stringify(summarizeExampleResult(excludeResp)));
    assertExcludeSuccess("groups.exclude", excludeResp);

    // 10. Пауза + search: после exclude члены не должны находиться в группе.
    console.log(`wait ${SEARCH_INDEX_DELAY_MS}ms for search index after exclude…`);
    await sleepMs(SEARCH_INDEX_DELAY_MS);
    const { items: afterExcludeHits } = await client.search.notes({
      text: MEMBER_COMMON_PREFIX,
      groupIds: [groupNoteId],
      take: 20,
      skip: 0,
    });
    console.log(
      JSON.stringify({
        phase: "after-exclude-search",
        count: afterExcludeHits.length,
        ids: afterExcludeHits.map((h) => noteViewId(h) ?? null),
      }),
    );
    const leftover = afterExcludeHits.map((h) => noteViewId(h)).filter((id) => id === memberAId || id === memberBId);
    if (leftover.length > 0) {
      throw new Error(`search after exclude: member(s) всё ещё в группе (${leftover.join(",")})`);
    }

    console.log("groups-notes-include-exclude: OK");
  } finally {
    // 11. Cleanup: оба member, unsetGroup, контейнер.
    for (const [label, id] of [
      ["member A", memberAId],
      ["member B", memberBId],
    ] as const) {
      if (!id) {
        continue;
      }
      const n = await client.notes.delete(id);
      console.log(`cleanup delete ${label}: removed ${n} item(s)`);
    }
    if (groupNoteId) {
      try {
        await client.notes.unsetGroup(groupNoteId, {});
      } catch {
        // ignore — delete ниже
      }
      const deletedGroup = await client.notes.delete(groupNoteId);
      console.log(`cleanup delete group: removed ${deletedGroup} item(s)`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
