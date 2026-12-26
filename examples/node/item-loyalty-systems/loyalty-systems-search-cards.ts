/**
 * Поиск карт в программе — create system → createLoyaltyCard → searchLoyaltyCards → cleanup.
 * Параметры — как в приложении Torrow (`text`, `sort: SequenceCardNumberDesc`, `take`/`skip`, `includeDeleted: false`).
 * Результат — страница `{ items, hasMore }`: следующая страница — `skip + take`, пока `hasMore`.
 *
 * Важно: cascade delete программы **не** удаляет карты — чистим карту, затем программу.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  LoyaltyCardUpdateNonKeyInformation,
  LoyaltyCardUpdateKeyInformation,
  LoyaltyCardIssueType,
  AnyoneAccess,
  type CreateLoyaltyCardReq,
  type LoyaltySystemItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { LoyaltyCardSortCondition } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Дефолты create-формы: AutoActive — карта сразу с номером (удобно для text-поиска).
const draft: LoyaltySystemItemForCreateOrUpdate = {
  loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
  loyaltyCardAnyoneAccess: AnyoneAccess.Read,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyDisallowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyDisallowed,
  name: "SDK loyalty-systems-search-cards (temp)",
  description: "Temporary loyalty system for searchLoyaltyCards.",
};

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/loyalty-systems-search-cards",
  });

  // 1. Профиль — нужен для create / createLoyaltyCard.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let systemId: string | undefined;
  let cardId: string | undefined;
  try {
    // 2. Временная программа лояльности.
    const created = await client.loyalty.systems.create(draft, { profileId });
    if (!created.id) {
      throw new Error("create: в ответе нет id программы");
    }
    systemId = created.id;
    console.log("create system:", JSON.stringify(summarizeExampleResult(created)));

    // 3. Выпуск карты в программе (createLoyaltyCard).
    const cardDraft: CreateLoyaltyCardReq = {
      profileId,
      basisItemId: null,
    };
    const card = await client.loyalty.systems.createLoyaltyCard(systemId, cardDraft);
    if (!card.id) {
      throw new Error("createLoyaltyCard: в ответе нет id карты");
    }
    cardId = card.id;
    console.log("createLoyaltyCard:", JSON.stringify(summarizeExampleResult(card)));

    // 4. Поиск по полному номеру карты (как в UI SearchInGroupLoyaltySystemState).
    const searchText = card.cardNumber?.fullNumber;
    if (!searchText) {
      throw new Error("createLoyaltyCard: в ответе нет cardNumber.fullNumber для text-поиска");
    }
    const { items: found, hasMore } = await client.loyalty.systems.searchLoyaltyCards(systemId, {
      text: searchText,
      take: 20,
      skip: 0,
      includeDeleted: false,
      sort: LoyaltyCardSortCondition.SequenceCardNumberDesc,
    });
    console.log(
      "searchLoyaltyCards:",
      JSON.stringify({ text: searchText, count: found.length, hasMore, ids: found.map((c) => c.id) }),
    );

    // 5. Убедиться, что выпущенная карта попала в выдачу.
    if (!found.some((c) => c.id === cardId)) {
      throw new Error(
        `searchLoyaltyCards: карта ${cardId} не найдена (text=${JSON.stringify(searchText)}, hit=${found.length})`,
      );
    }
    console.log("loyalty-systems-search-cards: OK");
  } finally {
    // 6. Cleanup: сначала карта (отдельный item), потом программа.
    if (cardId) {
      const n = await client.loyalty.cards.delete(cardId, {
        cascade: true,
        withPinnedItems: false,
      });
      console.log(`cleanup delete card: removed ${n} item(s)`);
    }
    if (systemId) {
      const n = await client.loyalty.systems.delete(systemId, {
        cascade: true,
        withPinnedItems: false,
      });
      console.log(`cleanup delete system: removed ${n} item(s)`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
