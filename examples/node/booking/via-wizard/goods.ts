/**
 * Заказ товаров через booking wizard + проверка sale quantity.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/goods.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { goodsBookingPlan, goodsSpec } from "../../_shared/demo-service-specs/goods.js";
import {
  expectSaleQuantitySnapshotsEqual,
  saleQuantitiesAfterPlan,
  snapshotSaleQuantities,
} from "../../_shared/book-via-order-api.js";
import { bookViaWizard } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию и создать временный магазин (Sale-группа) — тот же goodsSpec.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/goods-wizard" });
  const created = await createDemoService(client, goodsSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];
  const cancelled = new Set<string>();

  try {
    // Снимок остатка до заказа — иначе после create нельзя восстановить «было».
    const before = await snapshotSaleQuantities(client, created, goodsBookingPlan);

    // Plan: кофе 1 + фильтры 2 → firstSlot доставки; канал — wizard, не createOrder.
    const booked = await bookViaWizard(client, created, goodsBookingPlan);
    caseIds.push(booked.session.caseId!);
    const slotOpts = booked.timePeriod ? { timePeriod: booked.timePeriod } : undefined;

    // Остаток группы Sale должен упасть на сумму amount (verify helpers канал-агностичны).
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
  console.error("booking via-wizard goods — FAILED");
  console.error(error);
  process.exit(1);
});
