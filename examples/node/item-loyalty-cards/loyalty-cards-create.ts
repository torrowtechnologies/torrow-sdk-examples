/**
 * Выпуск карты клиента — temp system → `createLoyaltyCard` → cleanup.
 * Корневого `POST /loyaltycards` нет: выпуск только через программу (`client.loyalty.systems.createLoyaltyCard`).
 *
 * Cascade delete программы **не** удаляет карты — чистим карту, затем программу.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  LoyaltyCardUpdateNonKeyInformation,
  LoyaltyCardUpdateKeyInformation,
  AnyoneAccess,
  LoyaltyCardIssueType,
  type CreateLoyaltyCardReq,
  type LoyaltySystemItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Временная программа для выпуска карты (Manual — как типичный сценарий выдачи).
const draft: LoyaltySystemItemForCreateOrUpdate = {
  loyaltyCardIssueType: LoyaltyCardIssueType.Manual,
  loyaltyCardAnyoneAccess: AnyoneAccess.None,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyDisallowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyDisallowed,
  name: "SDK loyalty-cards-create (temp)",
  description: "Temporary loyalty system for createLoyaltyCard.",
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
    userAgent: "torrow-sdk-example/loyalty-cards-create",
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

    // 3. Выпуск карты (`createLoyaltyCard`; `basisItemId: null` — без заказа-основания).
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

    // 4. Прочитать карту через фасад карт.
    const read = await client.loyalty.cards.get(cardId);
    console.log("loyalty.cards.get:", JSON.stringify(summarizeExampleResult(read)));
    console.log("loyalty-cards-create: OK");
  } finally {
    // 5. Cleanup: сначала карта, потом программа.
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
