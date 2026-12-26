/**
 * Баланс автоматически созданной карты пользователя Torrow —
 * **`client.accountingTransactions.getBalance`**.
 *
 * OpenAPI: **`GET /api/v1/accountingtransactions/{torrowId}/balance`**.
 * Идентификатор карты берём из **`GET /api/v1/user/loyaltycard`**, поэтому
 * `TORROW_ACCOUNTING_TRANSACTION_ID` не нужен.
 *
 * Сессия: **`openExampleAuthSession`** или гостевой **`new TorrowClient()`** (см. **`examples/node/_shared/README.md`**).
 */
import { readAppCredentialsFromEnv, readTokenFilePathFromEnv } from "../_shared/session-env.js";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { TorrowClient } from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Путь к JSON-файлу для хранения токенов сессии
  // Смотрим, есть ли уже токены или app credentials — иначе работаем без входа (гостевой клиент)
  const tokenFilePath = readTokenFilePathFromEnv();
  const tokenStorage = new FileTokenStorage(tokenFilePath);
  const tokenSnapshot = await tokenStorage.load();
  const appCredentials = readAppCredentialsFromEnv();
  const canAuth = !!tokenSnapshot.accessToken?.trim() || !!tokenSnapshot.refreshToken?.trim() || !!appCredentials;

  let client;
  if (!canAuth) {
    // Клиент без входа: запросы уходят без заголовка Authorization
    client = new TorrowClient({
      userAgent: "torrow-sdk-example/81-accounting-transactions-balance",
    });
  } else {
    // Есть токены или app credentials — restore / OTP через openExampleAuthSession:
    // - appCredentials (Basic) для refresh/OTP; опциональны, если в файле уже есть access
    // - FileTokenStorage + deviceId/deviceType; connect → refresh или OTP (IMAP/stdin)
    // - готовый client: access-токен подставляется сам
    ({ client } = await openExampleAuthSession({
      userAgent: "torrow-sdk-example/81-accounting-transactions-balance",
    }));
  }

  // Получаем карту, которая автоматически создаётся для личного кабинета.
  const card = await client.user.getLoyaltyCard();
  if (!card?.id) {
    throw new Error("user.getLoyaltyCard: в ответе нет id карты");
  }

  // Используем id карты как torrowId для запроса её баланса.
  const balances = await client.accountingTransactions.getBalance(card.id);
  console.log(
    JSON.stringify(
      {
        cardId: card.id,
        balances,
      },
      null,
      2,
    ),
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
