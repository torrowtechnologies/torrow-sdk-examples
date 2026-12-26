/**
 * Списки личной ветки — `client.links.list` с `PlacementKind.User`: под parent и корневой (без `parentId`).
 * Показывает и отказы входа до HTTP: `tags` без `parentId` и Pinned без `parentId`.
 * Родительская и две дочерние заметки создаются внутри примера и удаляются в `finally`.
 *
 * Сессия: **`openExampleAuthSession`** (`examples/node/_shared/README.md`).
 * @exampleMutates true
 */
import {
  NoteType,
  PlacementKind,
  TorrowObjectType,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  type LinkListQuery,
  type NoteItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { sampleViewChildIdPrefixes } from "../_shared/log-example-result.js";
import {
  assertChildInList,
  assertPlacementApplied,
  cleanupNotes,
  createExampleNotes,
  listUserNoteViews,
  requireProfileId,
  viewItemId,
} from "../_shared/links-example.js";

// Позиции в массиве определяют роли созданных заметок: parent, первый child, второй child.
const drafts: NoteItemForCreateOrUpdate[] = [
  { noteType: NoteType.Html, name: "SDK links user list parent", data: "<p>Temporary parent note.</p>" },
  { noteType: NoteType.Html, name: "SDK links user list child 1", data: "<p>Temporary child note 1.</p>" },
  { noteType: NoteType.Html, name: "SDK links user list child 2", data: "<p>Temporary child note 2.</p>" },
];

// Корневой список: все личные представления домена notes без фильтра по parent.
const rootQuery: LinkListQuery = { kind: PlacementKind.User, take: 50, skip: 0 };

// Некорректные запросы: корневой список не фильтруется по tags, Pinned читается только под parent.
const invalidQueries: { label: string; query: LinkListQuery }[] = [
  { label: "User + tags без parentId", query: { kind: PlacementKind.User, tags: ["sdk-example"] } },
  { label: "Pinned без parentId", query: { kind: PlacementKind.Pinned } },
];

async function main(): Promise<void> {
  // Восстанавливаем сохранённую сессию или проходим OTP; client сам подставляет access token.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/links-list-user-root",
  });

  // Все id берём из ответов create, поэтому пример не требует id сущностей в env.
  const profileId = await requireProfileId(client);
  const ids = await createExampleNotes(client, profileId, drafts);
  const [parentId, firstChildId, secondChildId] = ids;

  try {
    // Кладём оба child под parent в личную ветку: attach пишет ровно одну пару за вызов.
    for (const [order, childId] of [firstChildId, secondChildId].entries()) {
      const attached = await client.links.attach({ parentId, childId, kind: PlacementKind.User, order });
      assertPlacementApplied(`links.attach ${childId}`, attached);
    }

    // Список под parent содержит его дочерние User-представления.
    const forParent = await listUserNoteViews(client, parentId);
    assertChildInList(forParent, firstChildId, "links.list User under parent");
    assertChildInList(forParent, secondChildId, "links.list User under parent");
    console.log(
      "links.list User under parent:",
      JSON.stringify({ count: forParent.length, sampleChildIdPrefixes: sampleViewChildIdPrefixes(forParent) }),
    );

    // Корневой список: тип child задаёт домен маршрута (`/notes/views/user`). Содержимое корня зависит от
    // всей личной структуры пользователя, поэтому проверяем только форму ответа и пишем, виден ли наш parent.
    const root = await client.links.list(TorrowObjectType.Note, rootQuery);
    if (!Array.isArray(root)) {
      throw new Error("links.list User root: ожидался массив представлений");
    }
    console.log(
      "links.list User root:",
      JSON.stringify({
        count: root.length,
        parentListed: root.some((view) => viewItemId(view) === parentId),
        sampleChildIdPrefixes: sampleViewChildIdPrefixes(root),
      }),
    );

    // SDK отклоняет некорректный запрос до HTTP: ошибка InvalidInput с замечанием по полю query.
    for (const { label, query } of invalidQueries) {
      try {
        await client.links.list(TorrowObjectType.Note, query);
        throw new Error(`links.list (${label}): ожидался отказ InvalidInput`);
      } catch (error: unknown) {
        if (!(error instanceof TorrowSdkError) || error.category !== TorrowSdkErrorCategory.InvalidInput) {
          throw error;
        }
        console.log(`links.list (${label}) refused:`, error.category);
      }
    }

    console.log("links-list-user-root: OK");
  } finally {
    // Удаляем заметки в обратном порядке создания: children, затем parent.
    await cleanupNotes(client, [...ids].reverse());
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
