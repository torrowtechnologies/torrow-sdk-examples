/**
 * Экскурсия на дату и время через order API.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-order-api/excursion-datetime.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import {
  excursionDatetimeBookingPlan,
  excursionDatetimeSpec,
} from "../../_shared/demo-service-specs/excursion-datetime.js";
import { bookViaOrderApi } from "../../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию; RegisterOnTime + DateTime → UI-режим selectTimeBegin.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-ts/examples/excursion-datetime-order",
  });
  const created = await createDemoService(client, excursionDatetimeSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Plan только time/firstSlot; длительность берётся из defaultDuration услуги.
    const order = await bookViaOrderApi(client, created, excursionDatetimeBookingPlan);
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
