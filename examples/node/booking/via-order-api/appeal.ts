/**
 * Заявка Appeal через order API (пустой plan).
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-order-api/appeal.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { appealBookingPlan, appealSpec } from "../../_shared/demo-service-specs/appeal.js";
import { bookViaOrderApi } from "../../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию и создать Appeal без групп/шагов времени.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/appeal-order" });
  const created = await createDemoService(client, appealSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Пустой plan: заказ без resourceList и timePeriod; время согласует исполнитель позже.
    const order = await bookViaOrderApi(client, created, appealBookingPlan);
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
