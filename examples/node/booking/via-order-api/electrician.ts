/**
 * Выезд электрика через order API.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-order-api/electrician.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { electricianBookingPlan, electricianSpec } from "../../_shared/demo-service-specs/electrician.js";
import { bookViaOrderApi, expectOverlapRejected } from "../../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию; OrderOnTime — вид работ → время → специалист (ресурс после слота).
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/electrician-order" });
  const created = await createDemoService(client, electricianSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Plan: diagnostics → firstSlot → alex; createOrder после проверки доступности шагов.
    const order = await bookViaOrderApi(client, created, electricianBookingPlan);
    caseIds.push(order.caseId);
    const slotOpts = order.timePeriod ? { timePeriod: order.timePeriod } : undefined;

    // Повтор к тому же специалисту на тот же интервал должен конфликтовать.
    await expectOverlapRejected(client, created, electricianBookingPlan, slotOpts);
    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
