/**
 * `client.groups.include` после `notes.setGroup`.
 * Members search / index delay — канон **`notes-include-exclude.ts`** (здесь только facade success).
 *
 * Сессия: **`openExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { assertIncludeSuccess, cleanupNotes, createParentChildNotes } from "../_shared/links-example.js";
import { ParticipantType } from "@torrow/sdk-client";

async function main(): Promise<void> {
  // 1. Открываем авторизованную SDK-сессию.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/groups-include",
  });

  // 2. Создаём временный group item и item-участник.
  const { parentId, childId } = await createParentChildNotes(client, {
    parentName: "SDK groups include container",
    childName: "SDK groups include member",
  });

  try {
    // 3. Настраиваем parent как группу, чтобы он принимал участников.
    const asGroup = await client.notes.setGroup(parentId, {
      rolesToInclude: [ParticipantType.Owner, ParticipantType.Editor, ParticipantType.Reader],
      rolesToReadItems: [ParticipantType.Owner, ParticipantType.Editor, ParticipantType.Reader],
      rolesToSearchItems: [ParticipantType.Owner, ParticipantType.Editor, ParticipantType.Reader],
      rolesToUpdateItems: [ParticipantType.Owner, ParticipantType.Editor],
      rolesToReadSubscribers: [ParticipantType.Owner, ParticipantType.Editor],
      rolesToSearchSubscribers: [ParticipantType.Owner, ParticipantType.Editor],
    });
    console.log("setGroup:", JSON.stringify(summarizeExampleResult(asGroup)));

    // 4. Добавляем child в группу массовой операцией.
    const includeResp = await client.groups.include({
      groupIds: [parentId],
      itemPropertiesList: [{ itemId: childId, order: 0 }],
      recursive: false,
    });
    console.log("groups.include:", JSON.stringify(summarizeExampleResult(includeResp)));
    assertIncludeSuccess("groups.include", includeResp);

    // 5. Группа создана и child добавлен; подробная индексация проверяется отдельным примером.
    console.log("groups-include: OK");
  } finally {
    // 6. Сначала пытаемся убрать child из группы, затем снимаем group-настройки.
    try {
      await client.groups.exclude({
        groupIds: [parentId],
        itemIds: [childId],
      });
    } catch {
      // ignore
    }
    try {
      await client.notes.unsetGroup(parentId, {});
    } catch {
      // ignore
    }

    // 7. Удаляем временные item независимо от результата сценария.
    await cleanupNotes(client, [childId, parentId]);
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
