/**
 * **Pinned link** — `client.links.attach` (Pinned) → `get` + `list` → `detach` → проверка отсутствия → cleanup.
 * Peer-видимость pinned другим пользователям не проверяем (см. `docs/guides/relations.md`).
 *
 * Сессия: **`openExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import { PlacementKind } from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import {
  assertChildAbsent,
  assertChildInList,
  assertLinkTypeIfPresent,
  assertPlacementApplied,
  cleanupNotes,
  createParentChildNotes,
  listPinnedNoteViews,
} from "../_shared/links-example.js";

// alias и tags относятся к самой связи (подпись и теги в структуре parent), а не к дочерней заметке.
const PINNED_ALIAS = "SDK pinned child";
const PINNED_TAGS = ["sdk-example", "pinned"];

async function main(): Promise<void> {
  // 1. Открываем авторизованную SDK-сессию.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/links-pinned-attach-detach",
  });

  // 2. Создаём временные parent и child для Pinned-связи.
  const { parentId, childId } = await createParentChildNotes(client, {
    parentName: "SDK links pinned parent",
    childName: "SDK links pinned child",
  });

  try {
    // 3. Прикрепляем один child к общей структуре parent. Applied — ACK подтвердил запись именно этой пары.
    const attached = await client.links.attach({
      parentId,
      childId,
      kind: PlacementKind.Pinned,
      order: 0,
      alias: PINNED_ALIAS,
      tags: PINNED_TAGS,
    });
    console.log("links.attach:", JSON.stringify(summarizeExampleResult(attached)));
    assertPlacementApplied("links.attach", attached);

    // 4. Точное чтение пары подтверждает свойства связи; список — что child виден под parent.
    const placement = await client.links.get(parentId, childId, PlacementKind.Pinned);
    if (placement.kind !== PlacementKind.Pinned || placement.alias !== PINNED_ALIAS) {
      throw new Error(`links.get: ожидалась Pinned-связь с alias ${PINNED_ALIAS}, got ${JSON.stringify(placement)}`);
    }
    const pinned = await listPinnedNoteViews(client, parentId);
    const hit = assertChildInList(pinned, childId, "links.list Pinned after attach");
    assertLinkTypeIfPresent(hit, PlacementKind.Pinned, "links.list Pinned after attach");

    // 5. Снимаем только эту Pinned-связь; заметки остаются.
    const detached = await client.links.detach(parentId, childId, PlacementKind.Pinned);
    console.log("links.detach:", JSON.stringify(summarizeExampleResult(detached)));
    assertPlacementApplied("links.detach", detached);

    // 6. Проверяем, что child исчез из Pinned-списка parent.
    const after = await listPinnedNoteViews(client, parentId);
    assertChildAbsent(after, childId, "links.list Pinned after detach");

    console.log("links-pinned-attach-detach: OK");
  } finally {
    // 7. Удаляем временные заметки (child раньше parent) независимо от результата сценария.
    await cleanupNotes(client, [childId, parentId]);
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
