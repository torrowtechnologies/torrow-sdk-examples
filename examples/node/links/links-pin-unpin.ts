/**
 * Переходы одной пары **User → Pinned → User** — `client.links.pin` / `client.links.unpin`.
 * Флоу: `docs/guides/relations.md`.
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
  listUserNoteViews,
  viewItemId,
} from "../_shared/links-example.js";

async function main(): Promise<void> {
  // 1. Открываем авторизованную SDK-сессию.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/links-pin-unpin",
  });

  // 2. Создаём временные parent и child для перехода User → Pinned.
  const { parentId, childId } = await createParentChildNotes(client, {
    parentName: "SDK links pin-unpin parent",
    childName: "SDK links pin-unpin child",
  });

  try {
    // 3. Сначала создаём User-связь: pin переводит в Pinned уже существующую личную связь этой пары.
    const attached = await client.links.attach({ parentId, childId, kind: PlacementKind.User, order: 0 });
    assertPlacementApplied("links.attach User", attached);

    // 4. Проверяем исходное состояние: child в личном списке parent.
    assertChildInList(await listUserNoteViews(client, parentId), childId, "links.list User before pin");

    // 5. User → Pinned. Backend снимает User перед созданием Pinned без общей транзакции: сбой между записями
    //    может оставить пару без связи. Query alias маршрут принимает, но текущий сервер его не применяет.
    const pinResp = await client.links.pin(parentId, childId);
    console.log("links.pin:", JSON.stringify(summarizeExampleResult(pinResp)));

    // 6. Обязательный результат pin: child появился в Pinned-списке.
    const pinned = await listPinnedNoteViews(client, parentId);
    const hit = assertChildInList(pinned, childId, "links.list Pinned after pin");
    assertLinkTypeIfPresent(hit, PlacementKind.Pinned, "links.list Pinned after pin");

    // Исчезновение из User-списка не проверяем жёстко: список может временно показывать child в обоих видах;
    // «конвертация» — продуктовый смысл перехода, а не контракт list.
    const userAfterPin = await listUserNoteViews(client, parentId);
    if (userAfterPin.some((h) => viewItemId(h) === childId)) {
      console.warn("links.list User after pin: child still listed (dual membership); not failing");
    }

    // 7. Pinned → User той же пары (порядок снятия и создания обратный pin).
    const unpinResp = await client.links.unpin(parentId, childId);
    console.log("links.unpin:", JSON.stringify(summarizeExampleResult(unpinResp)));

    // 8. Проверяем, что Pinned-связь снята, а User-связь восстановлена.
    assertChildAbsent(await listPinnedNoteViews(client, parentId), childId, "links.list Pinned after unpin");
    const userHit = assertChildInList(
      await listUserNoteViews(client, parentId),
      childId,
      "links.list User after unpin",
    );
    assertLinkTypeIfPresent(userHit, PlacementKind.User, "links.list User after unpin");

    console.log("links-pin-unpin: OK");
  } finally {
    // 9. Удаляем временные заметки (child раньше parent) независимо от результата сценария.
    await cleanupNotes(client, [childId, parentId]);
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
