/**
 * Список транзакций автоматически созданной карты пользователя Torrow —
 * **`client.accountingTransactions.listTransactions`**.
 *
 * OpenAPI: **`GET /api/v1/accountingtransactions/{torrowId}/transactions`**.
 * Идентификатор карты берём из **`GET /api/v1/user/loyaltycard`**.
 */
import { readAppCredentialsFromEnv, readTokenFilePathFromEnv } from "../_shared/session-env.js";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { TorrowClient } from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Восстанавливаем сохранённую сессию, если она есть.
  // Если токенов и app credentials нет, используем гостевой клиент
  // для endpoint'ов, доступных без авторизации.
  const tokenStorage = new FileTokenStorage(readTokenFilePathFromEnv());
  const tokenSnapshot = await tokenStorage.load();
  const canAuth =
    !!tokenSnapshot.accessToken?.trim() || !!tokenSnapshot.refreshToken?.trim() || !!readAppCredentialsFromEnv();

  let client;
  if (!canAuth) {
    client = new TorrowClient({
      userAgent: "torrow-sdk-example/82-accounting-transactions-list",
    });
  } else {
    ({ client } = await openExampleAuthSession({
      userAgent: "torrow-sdk-example/82-accounting-transactions-list",
    }));
  }

  // Получаем карту, которая автоматически создаётся для личного кабинета.
  const card = await client.user.getLoyaltyCard();
  if (!card?.id) {
    throw new Error("user.getLoyaltyCard: в ответе нет id карты");
  }

  // Берём первые 20 транзакций карты и исключаем удалённые записи.
  const transactions = await client.accountingTransactions.listTransactions(card.id, {
    take: 20,
    skip: 0,
    includeDeleted: false,
  });
  console.log(
    JSON.stringify(
      {
        cardId: card.id,
        transactionCount: transactions.length,

        // Полные данные транзакций оставляем в выводе для изучения ответа API.
        transactions,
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
