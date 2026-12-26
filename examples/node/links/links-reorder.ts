/**
 * Порядок дочерних элементов — `client.links.reorder`: два Pinned child → новые веса одним вызовом →
 * проверка через `links.get` → `detach` → cleanup. Для User-связей вызов тот же с `PlacementKind.User`.
 * Родительская и две дочерние заметки создаются внутри примера и удаляются в `finally`.
 *
 * Сессия: **`openExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import {
  NoteType,
  PlacementKind,
  PlacementWriteStatus,
  type NoteItemForCreateOrUpdate,
  type PlacementOrderInput,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import {
  assertChildInList,
  assertPlacementApplied,
  cleanupNotes,
  createExampleNotes,
  listPinnedNoteViews,
  requireProfileId,
} from "../_shared/links-example.js";

// Позиции в массиве определяют роли созданных заметок: parent, первый child, второй child.
const drafts: NoteItemForCreateOrUpdate[] = [
  { noteType: NoteType.Html, name: "SDK links reorder parent", data: "<p>Temporary parent note.</p>" },
  { noteType: NoteType.Html, name: "SDK links reorder child 1", data: "<p>Temporary child note 1.</p>" },
  { noteType: NoteType.Html, name: "SDK links reorder child 2", data: "<p>Temporary child note 2.</p>" },
];

async function main(): Promise<void> {
  // Авторизация нужна и для создания заметок, и для изменения структуры parent.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/links-reorder",
  });

  // Все id берём из ответов create, поэтому пример не требует id сущностей в env.
  const profileId = await requireProfileId(client);
  const ids = await createExampleNotes(client, profileId, drafts);
  const [parentId, firstChildId, secondChildId] = ids;

  try {
    // Прикрепляем два child под одним parent с исходными весами 0 и 1; attach пишет ровно одну пару за вызов.
    for (const [order, childId] of [firstChildId, secondChildId].entries()) {
      const attached = await client.links.attach({ parentId, childId, kind: PlacementKind.Pinned, order });
      assertPlacementApplied(`links.attach ${childId}`, attached);
    }
    const pinned = await listPinnedNoteViews(client, parentId);
    assertChildInList(pinned, firstChildId, "links.list Pinned after attach");
    assertChildInList(pinned, secondChildId, "links.list Pinned after attach");

    // Меняем местами: order — явный вес связи (не позиция в массиве), все child одного типа.
    const order: PlacementOrderInput[] = [
      { childId: secondChildId, order: 0 },
      { childId: firstChildId, order: 1 },
    ];
    const reordered = await client.links.reorder(parentId, PlacementKind.Pinned, order);
    console.log("links.reorder:", JSON.stringify(summarizeExampleResult(reordered)));

    // reorder возвращает статус по каждому child: Unknown значит, что ACK не подтвердил именно эту пару.
    const unconfirmed = reordered.filter((result) => result.status !== PlacementWriteStatus.Applied);
    if (unconfirmed.length > 0) {
      throw new Error(`links.reorder: не подтверждены ${unconfirmed.map((r) => r.childId).join(", ")}`);
    }

    // Независимое чтение каждой пары подтверждает сохранённые веса.
    for (const expected of order) {
      const placement = await client.links.get(parentId, expected.childId, PlacementKind.Pinned);
      if (placement.order !== expected.order) {
        throw new Error(`links.get ${expected.childId}: order=${placement.order}, expected ${expected.order}`);
      }
    }

    // Снимаем только связи; сами заметки очищаются отдельно в finally.
    for (const childId of [firstChildId, secondChildId]) {
      const detached = await client.links.detach(parentId, childId, PlacementKind.Pinned);
      assertPlacementApplied(`links.detach ${childId}`, detached);
    }

    console.log("links-reorder: OK");
  } finally {
    // Удаляем заметки в обратном порядке создания: children, затем parent.
    await cleanupNotes(client, [...ids].reverse());
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
