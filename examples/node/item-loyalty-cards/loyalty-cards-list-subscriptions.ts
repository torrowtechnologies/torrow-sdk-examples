/**
 * Чтение подписок карты — владелец карты (`list` / `get`), без роли менеджера программы.
 * Создание подписки менеджером — см. `loyalty-cards-create-subscription.ts`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

import { summarizeExampleResult } from "../_shared/log-example-result.js";

function summarizeSubscriptions(
  subscriptions: { subscriptionId?: string | null; name?: string | null; state?: number | null }[] | null | undefined,
): Record<string, unknown> {
  const list = subscriptions ?? [];

  return {
    count: list.length,
    items: list.map((s) => ({
      subscriptionId: s.subscriptionId ? `${s.subscriptionId.slice(0, 8)}…` : null,
      name: s.name ?? null,
      state: s.state ?? null,
    })),
  };
}

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/loyalty-cards-list-subscriptions",
  });

  // 1. Карта из ЛК (предпочтительно с уже существующими подписками).
  const { items: cards } = await client.loyalty.cards.list({ take: 30, skip: 0 });
  const card = cards.find((c) => c.id && (c.subscriptions?.length ?? 0) > 0) ?? cards.find((c) => c.id);
  if (!card?.id) {
    throw new Error("loyalty.cards.list пуст — нужна хотя бы одна карта в ЛК (loyalty-cards-create).");
  }
  console.log(
    "card (from list):",
    JSON.stringify({
      ...summarizeExampleResult(card),
      fullNumber: card.cardNumber?.fullNumber ?? null,
      subscriptions: summarizeSubscriptions(card.subscriptions),
    }),
  );

  // 2. Перечитать карту — подписки доступны владельцу.
  const read = await client.loyalty.cards.get(card.id, { includeChildItemStats: true });
  console.log(
    "card (get):",
    JSON.stringify({
      ...summarizeExampleResult(read),
      fullNumber: read.cardNumber?.fullNumber ?? null,
      subscriptions: summarizeSubscriptions(read.subscriptions),
    }),
  );
  console.log("loyalty-cards-list-subscriptions: OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
