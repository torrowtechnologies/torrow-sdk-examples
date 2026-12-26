/**
 * Экскурсия на дату через order API.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-order-api/excursion-date.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { excursionDateBookingPlan, excursionDateSpec } from "../../_shared/demo-service-specs/excursion-date.js";
import { bookViaOrderApi } from "../../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию; RegisterOnTime + Date → UI-режим selectDateBegin (проверяется в assertCreatedDemoService).
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/excursion-date-order" });
  const created = await createDemoService(client, excursionDateSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Plan только time/firstSlot; групп и ресурсов нет.
    const order = await bookViaOrderApi(client, created, excursionDateBookingPlan);
    caseIds.push(order.caseId);
    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseId: order.caseId }));
  } finally {
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
