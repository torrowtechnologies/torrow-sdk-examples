/**
 * `client.groups.exclude` после include. Без search — см. `notes-include-exclude.ts`.
 *
 * Сессия: **`openExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import {
  assertExcludeSuccess,
  assertIncludeSuccess,
  cleanupNotes,
  createParentChildNotes,
} from "../_shared/links-example.js";
import { ParticipantType } from "@torrow/sdk-client";

async function main(): Promise<void> {
  // 1. Открываем авторизованную SDK-сессию.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/groups-exclude",
  });

  // 2. Создаём временный group item и item-участник.
  const { parentId, childId } = await createParentChildNotes(client, {
    parentName: "SDK groups exclude container",
    childName: "SDK groups exclude member",
  });

  try {
    // 3. Настраиваем parent как группу перед добавлением участника.
    await client.notes.setGroup(parentId, {
      rolesToInclude: [ParticipantType.Owner, ParticipantType.Editor, ParticipantType.Reader],
      rolesToReadItems: [ParticipantType.Owner, ParticipantType.Editor, ParticipantType.Reader],
      rolesToSearchItems: [ParticipantType.Owner, ParticipantType.Editor, ParticipantType.Reader],
      rolesToUpdateItems: [ParticipantType.Owner, ParticipantType.Editor],
      rolesToReadSubscribers: [ParticipantType.Owner, ParticipantType.Editor],
      rolesToSearchSubscribers: [ParticipantType.Owner, ParticipantType.Editor],
    });

    // 4. Сначала добавляем child в группу, чтобы показать последующее исключение.
    const includeResp = await client.groups.include({
      groupIds: [parentId],
      itemPropertiesList: [{ itemId: childId, order: 0 }],
      recursive: false,
    });
    assertIncludeSuccess("groups.include", includeResp);

    // 5. Удаляем child из группы и проверяем успешный ответ операции.
    const excludeResp = await client.groups.exclude({
      groupIds: [parentId],
      itemIds: [childId],
    });
    console.log("groups.exclude:", JSON.stringify(summarizeExampleResult(excludeResp)));
    assertExcludeSuccess("groups.exclude", excludeResp);

    console.log("groups-exclude: OK");
  } finally {
    // 6. Снимаем group-настройки после записей в группу.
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
