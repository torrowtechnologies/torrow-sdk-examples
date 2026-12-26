/**
 * Карта лояльности текущего пользователя — `client.user.getLoyaltyCard`.
 *
 * OpenAPI: `GET /api/v1/user/loyaltycard`.
 * Это не `client.loyalty.cards.*` (CRUD карт в программе), а карта «на учётке».
 * Если карты нет — шлюз может ответить ошибкой: пример тогда завершается без fail.
 *
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { TorrowSdkError } from "@torrow/sdk-client";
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
    userAgent: "torrow-sdk-example/user-loyalty-card",
  });

  // 1. Карта лояльности, привязанная к текущему пользователю.
  try {
    const card = await client.user.getLoyaltyCard();
    console.log(
      "getLoyaltyCard:",
      JSON.stringify({
        ...summarizeExampleResult(card),
        state: card.state ?? null,
        loyaltySystemIdPrefix: card.loyaltySystemId ? `${card.loyaltySystemId.slice(0, 8)}…` : null,
        cardNumber: card.cardNumber?.fullNumber?.slice(0, 12) ?? null,
      }),
    );
  } catch (e: unknown) {
    if (e instanceof TorrowSdkError && (e.http?.status === 404 || e.http?.status === 400 || e.http?.status === 204)) {
      console.log(
        JSON.stringify({
          getLoyaltyCard: "skip",
          reason: `у пользователя нет карты лояльности (HTTP ${e.http?.status})`,
        }),
      );
      console.log("user-loyalty-card: OK (no card)");

      return;
    }
    throw e;
  }
  console.log("user-loyalty-card: OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
