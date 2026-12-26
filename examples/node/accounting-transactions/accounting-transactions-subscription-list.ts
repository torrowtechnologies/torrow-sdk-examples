/**
 * Список транзакций подписки карты лояльности —
 * **`client.accountingTransactions.listTransactions(subscriptionId)`**.
 *
 * `AccountId` транзакции может быть только id карты лояльности или id её подписки.
 * Case, Service, Resource и другие элементы не являются счетами транзакций.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/83-accounting-transactions-subscription-list",
  });

  // Находим карту пользователя, у которой есть хотя бы одна подписка.
  const { items: cards } = await client.loyalty.cards.list({ take: 30, skip: 0 });
  const card = cards.find((item) => item.id && item.subscriptions?.some((s) => s.subscriptionId));
  if (!card?.id) {
    throw new Error("loyalty.cards.list: не найдена карта с подпиской — нужна активная подписка карты.");
  }

  const subscription = card.subscriptions?.find((item) => item.subscriptionId);
  if (!subscription?.subscriptionId) {
    throw new Error("loyaltyCard.subscriptions: в подписке отсутствует subscriptionId");
  }

  // subscriptionId передаётся как torrowId счёта подписки.
  const transactions = await client.accountingTransactions.listTransactions(subscription.subscriptionId, {
    take: 20,
    skip: 0,
    includeDeleted: false,
  });

  console.log(
    JSON.stringify(
      summarizeExampleResult({
        cardId: card.id,
        subscriptionId: subscription.subscriptionId,
        subscriptionName: subscription.name ?? null,
        transactionCount: transactions.length,
        transactions,
      }),
    ),
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
