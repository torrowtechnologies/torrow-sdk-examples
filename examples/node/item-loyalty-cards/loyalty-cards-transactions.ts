/**
 * Транзакции и баланс карты — `listTransactions` + `getBalance`.
 * Карту берём из личного списка (`list`), без env-id.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

import { summarizeExampleResult } from "../_shared/log-example-result.js";

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/loyalty-cards-transactions",
  });

  // 1. Карта из ЛК (заранее подготовленная / любая из personallist).
  const { items: cards } = await client.loyalty.cards.list({ take: 20, skip: 0 });
  const card = cards.find((c) => c.id);
  if (!card?.id) {
    throw new Error("loyalty.cards.list пуст — выпусти карту в приложении или запусти loyalty-cards-create.");
  }
  console.log(
    "card:",
    JSON.stringify({
      ...summarizeExampleResult(card),
      fullNumber: card.cardNumber?.fullNumber ?? null,
    }),
  );

  // 2. Транзакции и баланс по этой карте.
  const [transactions, balance] = await Promise.all([
    client.loyalty.cards.listTransactions(card.id, { take: 20, skip: 0 }),
    client.loyalty.cards.getBalance(card.id),
  ]);
  console.log(
    JSON.stringify({
      cardId: card.id,
      transactionCount: transactions.length,
      sampleTransactionTypes: transactions.slice(0, 5).map((t) => t.type ?? null),
      balanceProductCount: balance.length,
      sampleBalances: balance.slice(0, 5).map((b) => ({
        productId: b.productId ?? null,
        amount: b.amount ?? null,
      })),
    }),
  );
  console.log("loyalty-cards-transactions: OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
