/**
 * Текстовый поиск контактов — **`client.search.contacts`**.
 *
 * OpenAPI: **`GET /api/v1/search/contacts`** (`take`, `skip`, `text`, `distance`,
 * `groupIds`, `usersOnly`).
 *
 * Текстовый поиск индексирует только **`PublicAvailable`** / **`PublicWithRequest`**
 * (`Personal` / `Private` / `Link` — нет). Начальная публичность задаётся через
 * create-options.
 *
 * Сценарий: create с `PublicAvailable` → пауза индекса → `search.contacts` →
 * assert hit → cleanup.
 *
 * Требует аутентифицированную сессию.
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { PublicityType, type ContactItemForCreateOrUpdate, type ContactView } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

/** Пауза после publicity: текстовый индекс обновляется асинхронно. */
const SEARCH_INDEX_DELAY_MS = 3000;

/** Уникальный токен в имени — чтобы search не зависел от чужих контактов аккаунта. */
const SEARCH_TOKEN = "SDK-search-contacts-unique";

const contactDraft: ContactItemForCreateOrUpdate = {
  name: `SDK search-contacts (${SEARCH_TOKEN})`,
  firstName: "SDK",
  lastName: SEARCH_TOKEN,
};

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function contactViewId(hit: ContactView): string | undefined {
  return hit.masterItemId ?? hit.itemObject?.id ?? undefined;
}

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP; опциональны, если в файле уже есть access
  // - FileTokenStorage + deviceId/deviceType; connect → refresh или OTP (IMAP/stdin)
  // - готовый client: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/78-search-contacts",
  });

  // Профиль нужен для query profileId у contacts.create
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let contactId: string | undefined;
  try {
    // Создаём сразу общедоступный контакт с уникальным токеном в name/lastName — цель для search.contacts.
    const created = await client.contacts.create(contactDraft, {
      profileId,
      publicityType: PublicityType.PublicAvailable,
    });
    contactId = created.id ?? undefined;
    if (!contactId) {
      throw new Error("contacts.create: нет id");
    }
    console.log("create contact:", JSON.stringify(summarizeExampleResult(created)));

    // Пауза: без неё свежий public-контакт часто ещё не в индексе.
    console.log(`wait ${SEARCH_INDEX_DELAY_MS}ms for search index…`);
    await sleepMs(SEARCH_INDEX_DELAY_MS);

    // GET /api/v1/search/contacts — страница { items, hasMore }; usersOnly=false = люди и «не-юзеры».
    // Следующая страница — skip + take, пока hasMore.
    const { items: hits, hasMore } = await client.search.contacts({
      text: SEARCH_TOKEN,
      take: 10,
      skip: 0,
      usersOnly: false,
    });
    console.log(
      "search.contacts:",
      JSON.stringify({
        text: SEARCH_TOKEN,
        count: hits.length,
        hasMore,
        sample: hits.slice(0, 5).map((h) => {
          const id = contactViewId(h);

          return {
            idPrefix: id ? `${id.slice(0, 8)}…` : "?",
            name: h.name?.slice(0, 48) ?? null,
          };
        }),
      }),
    );

    // Проверяем, что созданный контакт попал в выдачу (ContactView.id нет — смотрим masterItemId)
    const found = hits.some((h) => contactViewId(h) === contactId);
    if (!found) {
      throw new Error(
        `search.contacts: ожидался hit с id=${contactId} по text="${SEARCH_TOKEN}", ` + `got ${hits.length} hit(s)`,
      );
    }
    console.log("search-contacts: create(PublicAvailable) → search hit — OK");
  } finally {
    // Cleanup: удаляем временный контакт даже при ошибке поиска
    if (contactId) {
      const deleted = await client.contacts.delete(contactId);
      console.log(`cleanup delete contact: removed ${deleted} item(s)`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
