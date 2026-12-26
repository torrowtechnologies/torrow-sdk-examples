/**
 * `client.links.update` — set/clear Pinned alias/tags, order-only, отказ User+alias.
 * Dual-link coexistence покрыт unit-тестами; здесь — самодостаточный сценарий без хрупкой dual-link фикстуры.
 *
 * Сессия: **`openExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import {
  NoteType,
  PlacementKind,
  PlacementWriteStatus,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  type NoteItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import {
  assertChildInList,
  cleanupNotes,
  createExampleNotes,
  listPinnedNoteViews,
  requireProfileId,
} from "../_shared/links-example.js";

// Порядок задаёт роли: parent, child для Pinned update, child для отказа User+alias.
const NOTE_DRAFTS: NoteItemForCreateOrUpdate[] = [
  { noteType: NoteType.Html, name: "SDK links-update parent", data: "<p>Placement update parent.</p>" },
  { noteType: NoteType.Html, name: "SDK links-update pinned child", data: "<p>Pinned placement update.</p>" },
  { noteType: NoteType.Html, name: "SDK links-update user child", data: "<p>User placement update refusal.</p>" },
];

async function main(): Promise<void> {
  // 1. Открываем авторизованную SDK-сессию.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/links-update",
  });

  // 2. Создаём parent и два child: один для Pinned update, второй для отказа User+alias.
  //    Helper сам удалит уже созданные заметки, если создание оборвётся посередине.
  const profileId = await requireProfileId(client);
  const [parentId, childId, userChildId] = await createExampleNotes(client, profileId, NOTE_DRAFTS);
  const createdIds = [userChildId, childId, parentId];

  try {
    // 3. Создаём существующую Pinned-пару через attach (update не создаёт связь).
    const attached = await client.links.attach({
      parentId,
      childId,
      kind: PlacementKind.Pinned,
      order: 3,
      alias: "before",
      tags: ["sdk"],
    });
    console.log("attach pinned:", JSON.stringify(summarizeExampleResult(attached)));
    if (attached.status !== PlacementWriteStatus.Applied) {
      throw new Error(`attach expected Applied, got ${attached.status}`);
    }

    // 4. Меняем подпись связи; tags/order должны сохраниться через RMW merge.
    const setAlias = await client.links.update({
      parentId,
      childId,
      kind: PlacementKind.Pinned,
      alias: "after",
    });
    console.log("update alias:", JSON.stringify(summarizeExampleResult(setAlias)));
    const setAliasPlacement = setAlias.placement;
    if (
      setAlias.status !== PlacementWriteStatus.Applied ||
      setAliasPlacement?.kind !== PlacementKind.Pinned ||
      setAliasPlacement.alias !== "after"
    ) {
      throw new Error("update alias: expected Applied with alias after");
    }
    if (!setAliasPlacement.tags?.includes("sdk") || setAliasPlacement.order !== 3) {
      throw new Error("update alias: neighbors tags/order must be preserved");
    }

    // 5. Очищаем tags связи (null → clear на include-RMW).
    const clearTags = await client.links.update({
      parentId,
      childId,
      kind: PlacementKind.Pinned,
      tags: null,
    });
    console.log("update clear tags:", JSON.stringify(summarizeExampleResult(clearTags)));
    const clearTagsPlacement = clearTags.placement;
    if (
      clearTags.status !== PlacementWriteStatus.Applied ||
      clearTagsPlacement?.kind !== PlacementKind.Pinned ||
      (clearTagsPlacement.tags != null && clearTagsPlacement.tags.length > 0)
    ) {
      throw new Error("update clear tags: expected Applied with empty/absent tags");
    }

    // 6. Order-only clear: тело updateorder требует int → SDK отправляет 0.
    const clearOrder = await client.links.update({
      parentId,
      childId,
      kind: PlacementKind.Pinned,
      order: null,
    });
    console.log("update clear order:", JSON.stringify(summarizeExampleResult(clearOrder)));
    if (clearOrder.status !== PlacementWriteStatus.Applied || clearOrder.placement?.order !== 0) {
      throw new Error("update clear order: expected Applied with order 0");
    }

    // 7. Отдельная User-пара: alias в patch → InvalidInput до записи.
    const userAttached = await client.links.attach({
      parentId,
      childId: userChildId,
      kind: PlacementKind.User,
      order: 1,
    });
    console.log("attach user:", JSON.stringify(summarizeExampleResult(userAttached)));
    try {
      await client.links.update({
        parentId,
        childId: userChildId,
        kind: PlacementKind.User,
        alias: "personal-misuse",
      });
      throw new Error("User+alias must reject");
    } catch (error) {
      if (!(error instanceof TorrowSdkError) || error.category !== TorrowSdkErrorCategory.InvalidInput) {
        throw error;
      }
      console.log("User+alias refused:", error.category);
    }

    // 8. Pinned child остаётся в представлении после update-сценария.
    const pinned = await listPinnedNoteViews(client, parentId);
    assertChildInList(pinned, childId, "links.list Pinned after update");

    console.log("links-update: OK");
  } finally {
    // 9. Удаляем только свои подтверждённые временные элементы.
    await cleanupNotes(client, createdIds);
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
