/**
 * Авто-аренда коворкинга (intervalMinutes: 120).
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-order-api/auto-rent-coworking.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import {
  autoRentCoworkingBookingPlan,
  autoRentCoworkingSpec,
} from "../../_shared/demo-service-specs/auto-rent-coworking.js";
import { bookViaOrderApi, expectOverlapRejected } from "../../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию; AutoRent — сначала интервал, затем свободное место (время до ресурса).
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-ts/examples/auto-rent-coworking-order",
  });
  const created = await createDemoService(client, autoRentCoworkingSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];
  const bookOpts = { intervalMinutes: 120 };

  try {
    // desired window 120 мин; шаги услуги — Time → Resource.
    const order = await bookViaOrderApi(client, created, autoRentCoworkingBookingPlan, bookOpts);
    caseIds.push(order.caseId);
    const verifyOpts = { ...bookOpts, ...(order.timePeriod ? { timePeriod: order.timePeriod } : {}) };

    // Повтор того же окна и места — конфликт.
    await expectOverlapRejected(client, created, autoRentCoworkingBookingPlan, verifyOpts);
    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
