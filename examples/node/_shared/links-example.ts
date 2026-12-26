/**
 * Helpers for `examples/node/links/*` and `examples/node/groups/*`: временные заметки parent/child, проверки
 * членства в списках `client.links.list`, ACK записей и очистка. Без setGroup — group-примеры вызывают
 * `notes.setGroup` сами.
 */
import {
  LinkType,
  NoteType,
  PlacementKind,
  PlacementWriteStatus,
  TorrowObjectType,
  type ExcludeResp,
  type IncludeExcludeResp,
  type NoteItemForCreateOrUpdate,
  type NoteView,
  type PlacementWriteResult,
  type TorrowClient,
} from "@torrow/sdk-client";
import { summarizeExampleResult } from "./log-example-result.js";

/** Временные элементы сценария с одной связью: профиль создания, родитель и дочерний элемент. */
export interface LinksParentChild {
  /** Профиль текущего пользователя, от имени которого созданы заметки. */
  profileId: string;
  /** Временная заметка-родитель. */
  parentId: string;
  /** Временная дочерняя заметка. */
  childId: string;
}

/** ID дочернего элемента представления: `masterItemId` или id вложенного объекта. */
export function viewItemId(hit: NoteView): string | undefined {
  return hit.masterItemId ?? hit.itemObject?.id ?? undefined;
}

/** Профиль создания берётся из текущей сессии, а не из env. */
export async function requireProfileId(client: TorrowClient): Promise<string> {
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  return profileId;
}

/**
 * Создаёт корневые заметки по порядку и возвращает их ID в том же порядке. Связи между ними появляются только
 * после вызовов `client.links`. Если создание оборвалось посередине, уже созданные заметки удаляются.
 */
export async function createExampleNotes(
  client: TorrowClient,
  profileId: string,
  drafts: readonly NoteItemForCreateOrUpdate[],
): Promise<string[]> {
  const ids: string[] = [];
  try {
    for (const draft of drafts) {
      const created = await client.notes.create(draft, { profileId });
      const id = created.id ?? undefined;
      if (!id) {
        throw new Error("notes.create: в ответе нет id заметки");
      }
      ids.push(id);
      console.log("create note:", JSON.stringify(summarizeExampleResult(created)));
    }

    return ids;
  } catch (error: unknown) {
    // Дочерние (созданные позже) удаляем раньше родителя.
    await cleanupNotes(client, [...ids].reverse());
    throw error;
  }
}

/** parentData и childData — HTML-строки. */
export async function createParentChildNotes(
  client: TorrowClient,
  names: { parentName: string; childName: string; parentData?: string; childData?: string },
): Promise<LinksParentChild> {
  const profileId = await requireProfileId(client);
  const [parentId, childId] = await createExampleNotes(client, profileId, [
    { noteType: NoteType.Html, name: names.parentName, data: names.parentData ?? "<p>Links example parent.</p>" },
    { noteType: NoteType.Html, name: names.childName, data: names.childData ?? "<p>Links example child.</p>" },
  ]);

  return { profileId, parentId, childId };
}

export function assertChildInList(hits: NoteView[], childId: string, label: string): NoteView {
  const hit = hits.find((h) => viewItemId(h) === childId);
  if (!hit) {
    throw new Error(`${label}: child ${childId} не найден (ids=${hits.map((h) => viewItemId(h) ?? "?").join(",")})`);
  }

  return hit;
}

export function assertChildAbsent(hits: NoteView[], childId: string, label: string): void {
  if (hits.some((h) => viewItemId(h) === childId)) {
    throw new Error(`${label}: child ${childId} всё ещё в списке`);
  }
}

/**
 * Soft-check `itemLink.linkType`: если поля нет — `console.warn` и skip (намеренно, не hard-fail);
 * иначе equals. Вид размещения `PlacementKind` сопоставляется с типом связи представления `LinkType`.
 */
export function assertLinkTypeIfPresent(hit: NoteView, kind: PlacementKind, label: string): void {
  const expected = kind === PlacementKind.User ? LinkType.User : LinkType.Pinned;
  const lt = hit.itemLink?.linkType;
  if (lt == null) {
    console.warn(`${label}: itemLink.linkType absent (item=${viewItemId(hit) ?? "?"}); skip type assert`);

    return;
  }
  if (lt !== expected) {
    throw new Error(`${label}: itemLink.linkType=${lt}, expected ${expected}`);
  }
}

/** Запись одной пары `links.attach` / `detach` подтверждена ACK: связь создана или снята именно сейчас. */
export function assertPlacementApplied(label: string, result: PlacementWriteResult): void {
  if (result.status !== PlacementWriteStatus.Applied) {
    throw new Error(`${label}: ожидался status=${PlacementWriteStatus.Applied}, got ${result.status}`);
  }
}

/** Дочерние заметки под parent в личной ветке текущего пользователя (User). */
export async function listUserNoteViews(client: TorrowClient, parentId: string): Promise<NoteView[]> {
  return client.links.list(TorrowObjectType.Note, { kind: PlacementKind.User, parentId, take: 50, skip: 0 });
}

/** Дочерние заметки, прикреплённые к общей структуре parent (Pinned). */
export async function listPinnedNoteViews(client: TorrowClient, parentId: string): Promise<NoteView[]> {
  return client.links.list(TorrowObjectType.Note, { kind: PlacementKind.Pinned, parentId, take: 50, skip: 0 });
}

/** Local copies in `groups/notes-include-exclude.ts` are intentional — do not DRY into this module in this PR. */
export function assertIncludeSuccess(label: string, resp: IncludeExcludeResp): void {
  if (resp.includeResp?.success !== true) {
    throw new Error(`${label}: ожидался includeResp.success=true, got ${JSON.stringify(resp)}`);
  }
}

/** Dual-shape `ExcludeResp | IncludeExcludeResp` намеренно — не сужать до `ExcludeResp` (ветка `excludeResp`: запас / симметрия с include-assert). */
export function assertExcludeSuccess(label: string, resp: ExcludeResp | IncludeExcludeResp): void {
  const ok =
    ("success" in resp && resp.success === true) || ("excludeResp" in resp && resp.excludeResp?.success === true);
  if (!ok) {
    throw new Error(`${label}: ожидался success=true, got ${JSON.stringify(resp)}`);
  }
}

/** Удаляет заметки в переданном порядке: сначала дочерние, затем родителей/группы. */
export async function cleanupNotes(client: TorrowClient, ids: Array<string | undefined>): Promise<void> {
  for (const id of ids) {
    if (!id) {
      continue;
    }
    try {
      const n = await client.notes.delete(id);
      console.log(`cleanup delete ${id}: removed ${n} item(s)`);
    } catch (e: unknown) {
      // Ошибка одного cleanup не должна помешать удалить остальные временные элементы.
      console.warn(`cleanup delete ${id} failed:`, e);
    }
  }
}
