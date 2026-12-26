/**
 * Размещение и группа вместе: **Pinned** (`client.links.attach`) + **group** (`client.groups.include`) → `groups.exclude`.
 * Связь в структуре и членство в группе — независимые записи: снятие одной не снимает другую.
 * Переключатель групп одного элемента в приложении Torrow — `client.groups.update(itemId, { groups, parentId })`.
 *
 * Сессия: **`openExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import {
  assertChildInList,
  assertExcludeSuccess,
  assertIncludeSuccess,
  assertLinkTypeIfPresent,
  assertPlacementApplied,
  cleanupNotes,
  createParentChildNotes,
  listPinnedNoteViews,
} from "../_shared/links-example.js";
import { ParticipantType, PlacementKind, type SetGroupItemReq } from "@torrow/sdk-client";

// Роли группы: кто включает, читает и ищет элементы группы и её подписчиков.
const GROUP_ROLES: SetGroupItemReq = {
  rolesToInclude: [ParticipantType.Owner, ParticipantType.Editor, ParticipantType.Reader],
  rolesToReadItems: [ParticipantType.Owner, ParticipantType.Editor, ParticipantType.Reader],
  rolesToSearchItems: [ParticipantType.Owner, ParticipantType.Editor, ParticipantType.Reader],
  rolesToUpdateItems: [ParticipantType.Owner, ParticipantType.Editor],
  rolesToReadSubscribers: [ParticipantType.Owner, ParticipantType.Editor],
  rolesToSearchSubscribers: [ParticipantType.Owner, ParticipantType.Editor],
};

async function main(): Promise<void> {
  // 1. Открываем авторизованную SDK-сессию.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/groups-attach-then-include",
  });

  // 2. Создаём временный group item и item-участник.
  const { parentId, childId } = await createParentChildNotes(client, {
    parentName: "SDK groups attach+include container",
    childName: "SDK groups attach+include child",
  });

  let groupSet = false;
  try {
    // 3. Настраиваем parent как группу перед созданием обеих связей.
    await client.notes.setGroup(parentId, GROUP_ROLES);
    groupSet = true;

    // 4. Прикрепляем child к структуре parent (Pinned) и задаём подпись/теги связи.
    const attached = await client.links.attach({
      parentId,
      childId,
      kind: PlacementKind.Pinned,
      order: 0,
      alias: "SDK grouped child",
      tags: ["sdk-example", "group"],
    });
    console.log("links.attach:", JSON.stringify(summarizeExampleResult(attached)));
    assertPlacementApplied("links.attach", attached);

    const pinned = await listPinnedNoteViews(client, parentId);
    const hit = assertChildInList(pinned, childId, "links.list Pinned after attach");
    assertLinkTypeIfPresent(hit, PlacementKind.Pinned, "links.list Pinned after attach");

    // 5. Дополнительно включаем тот же child в группу parent. Членство индексируется асинхронно —
    //    проверку через search показывает notes-include-exclude.ts; здесь проверяем ACK.
    const groupResp = await client.groups.include({
      groupIds: [parentId],
      itemPropertiesList: [{ itemId: childId, order: 0 }],
      recursive: false,
    });
    console.log("groups.include:", JSON.stringify(summarizeExampleResult(groupResp)));
    assertIncludeSuccess("groups.include", groupResp);

    // 6. Исключаем child из группы: Pinned-связь в структуре parent при этом остаётся.
    const excludeResp = await client.groups.exclude({ groupIds: [parentId], itemIds: [childId] });
    console.log("groups.exclude:", JSON.stringify(summarizeExampleResult(excludeResp)));
    assertExcludeSuccess("groups.exclude", excludeResp);
    assertChildInList(await listPinnedNoteViews(client, parentId), childId, "links.list Pinned after groups.exclude");

    console.log("groups-attach-then-include: OK");
  } finally {
    // 7. Снимаем group-настройки, только если они были заданы этим запуском.
    if (groupSet) {
      try {
        await client.notes.unsetGroup(parentId, {});
      } catch (e: unknown) {
        console.warn("cleanup unsetGroup failed:", e);
      }
    }

    // 8. Удаляем временные item (child раньше parent) независимо от результата сценария.
    await cleanupNotes(client, [childId, parentId]);
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
