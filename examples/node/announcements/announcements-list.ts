/**
 * Список объявлений — **`client.announcements.list`**.
 *
 * OpenAPI: **`GET /api/v1/announcements`** (фильтр дат — **`lmFrom`** / **`lmTo`**; в wire SDK передаёт имена Swagger `lmfrom` / `lmto`).
 * На шлюзе:
 * - **`language` фактически обязателен** (пустой → HTTP 500 / `Language is null or empty`);
 * - без **`state`** / **`stateList`** ответ пустой (лента приложения Torrow запрашивает `New` и `Hidden`).
 * - анонимный доступ не работает — нужен Bearer (сессия).
 *
 * Таблица — поля ленты как в приложении Torrow:
 * category, text, sender, creationDate, userMessage, связанный item*View + type/state/priority/id.
 *
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { AnnouncementState, ItemViewSortCondition, type AnnouncementInfo } from "@torrow/sdk-client";

type NamedView = { name?: string | null } | null | undefined;

const ITEM_VIEW_KEYS = [
  "itemContactView",
  "itemContextView",
  "itemNoteView",
  "itemCaseView",
  "itemCalendarView",
  "itemServiceView",
  "itemResourceView",
  "itemLoyaltyCardView",
  "itemLoyaltySystemView",
] as const satisfies readonly (keyof AnnouncementInfo)[];

function viewName(view: NamedView): string | null {
  return view?.name ?? null;
}

function relatedItem(a: AnnouncementInfo): { itemKind: string | null; itemName: string | null } {
  for (const key of ITEM_VIEW_KEYS) {
    const view = a[key] as NamedView;
    if (view) {
      return { itemKind: key.replace(/^item|View$/g, ""), itemName: viewName(view) };
    }
  }

  return { itemKind: null, itemName: null };
}

function toTableRow(a: AnnouncementInfo) {
  const { itemKind, itemName } = relatedItem(a);

  return {
    id: a.id ?? null,
    type: a.type ?? null,
    state: a.state ?? null,
    category: a.category ?? null,
    priority: a.priority ?? null,
    text: a.text ?? null,
    userMessage: a.userMessage ?? null,
    creationDate: a.creationDate?.toISOString() ?? null,
    sender: viewName(a.senderProfileView),
    recipient: viewName(a.recipientProfileView),
    itemKind,
    itemName,
  };
}

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP; опциональны, если в файле уже есть access
  // - FileTokenStorage + deviceId/deviceType; connect → refresh или OTP (IMAP/stdin)
  // - готовый client: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/80-announcements-list",
  });

  // Как лента в приложении Torrow: New (новые) + Hidden (обработанные).
  const list = await client.announcements.list({
    language: "ru",
    stateList: [AnnouncementState.New, AnnouncementState.Hidden],
    take: 20,
    skip: 0,
    includeDeleted: false,
    sort: ItemViewSortCondition.LastModifiedDesc,
  });
  console.log(`announcements count: ${list.length}`);
  console.table(list.map(toTableRow));
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
