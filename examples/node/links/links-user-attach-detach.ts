/**
 * **User link** — `client.links.attach` (User) → `get` + `list` → `detach` → проверка отсутствия → cleanup.
 * User-связь — личная ветка mind map текущего пользователя: alias/tags у неё нет, только order.
 * Принятие приглашения / сохранение по ссылке — `saveToMindMap` item-фасада (`docs/guides/relations.md`).
 *
 * Сессия: **`openExampleAuthSession`** (`examples/node/_shared/README.md`).
 * @exampleMutates true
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
  listUserNoteViews,
} from "../_shared/links-example.js";

async function main(): Promise<void> {
  // 1. Открываем авторизованную SDK-сессию.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/links-user-attach-detach",
  });

  // 2. Создаём временные parent и child для User-связи.
  const { parentId, childId } = await createParentChildNotes(client, {
    parentName: "SDK links user parent",
    childName: "SDK links user child",
  });

  try {
    // 3. Кладём child под parent в личную ветку. Backend может сначала снять Pinned той же пары —
    //    исход этого снятия описывает oppositeStatus (здесь Pinned не было).
    const attached = await client.links.attach({ parentId, childId, kind: PlacementKind.User, order: 0 });
    console.log("links.attach:", JSON.stringify(summarizeExampleResult(attached)));
    assertPlacementApplied("links.attach", attached);

    // 4. Точное чтение пары и список личных дочерних элементов parent.
    const placement = await client.links.get(parentId, childId, PlacementKind.User);
    if (placement.kind !== PlacementKind.User) {
      throw new Error(`links.get: ожидалась User-связь, got ${JSON.stringify(placement)}`);
    }
    const userViews = await listUserNoteViews(client, parentId);
    const hit = assertChildInList(userViews, childId, "links.list User after attach");
    assertLinkTypeIfPresent(hit, PlacementKind.User, "links.list User after attach");

    // 5. Снимаем User-связь этой пары.
    const detached = await client.links.detach(parentId, childId, PlacementKind.User);
    console.log("links.detach:", JSON.stringify(summarizeExampleResult(detached)));
    assertPlacementApplied("links.detach", detached);

    // 6. Убеждаемся, что child удалён из личного списка parent.
    assertChildAbsent(await listUserNoteViews(client, parentId), childId, "links.list User after detach");

    console.log("links-user-attach-detach: OK");
  } finally {
    // 7. Удаляем временные заметки (child раньше parent) независимо от результата сценария.
    await cleanupNotes(client, [childId, parentId]);
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
