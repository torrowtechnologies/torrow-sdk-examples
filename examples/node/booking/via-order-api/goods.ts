/**
 * Заказ товаров через order API + проверка sale quantity.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-order-api/goods.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { goodsBookingPlan, goodsSpec } from "../../_shared/demo-service-specs/goods.js";
import {
  bookViaOrderApi,
  expectSaleQuantitySnapshotsEqual,
  saleQuantitiesAfterPlan,
  snapshotSaleQuantities,
} from "../../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию и создать временный магазин (Sale-группа).
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/goods-order" });
  const created = await createDemoService(client, goodsSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];
  const cancelled = new Set<string>();

  try {
    // Снимок остатка до заказа — иначе после create нельзя восстановить «было».
    const before = await snapshotSaleQuantities(client, created, goodsBookingPlan);

    // Plan задаёт amount (кофе 1, фильтры 2); firstSlot для доставки.
    const order = await bookViaOrderApi(client, created, goodsBookingPlan);
    caseIds.push(order.caseId);
    const slotOpts = order.timePeriod ? { timePeriod: order.timePeriod } : undefined;

    // Остаток группы Sale должен упасть на сумму amount выбранных позиций.
    const afterOrder = await snapshotSaleQuantities(client, created, goodsBookingPlan, slotOpts);
    expectSaleQuantitySnapshotsEqual(afterOrder, saleQuantitiesAfterPlan(before, created, goodsBookingPlan));

    // Отмена явная в сценарии; затем остаток снова равен снимку до заказа.
    for (const caseId of caseIds) {
      await client.cases.cancelCase(caseId, { userMessage: "Проверка восстановления остатка SDK-примером" });
      cancelled.add(caseId);
    }
    const afterCancel = await snapshotSaleQuantities(client, created, goodsBookingPlan, slotOpts);
    expectSaleQuantitySnapshotsEqual(afterCancel, before);

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    await deleteDemoService(client, created, { caseIds, alreadyCancelledCaseIds: cancelled });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
