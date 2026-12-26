/**
 * Посуточная аренда коттеджа (intervalDays: 3).
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-order-api/rent-cottage.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { rentCottageBookingPlan, rentCottageSpec } from "../../_shared/demo-service-specs/rent-cottage.js";
import { bookViaOrderApi, expectOverlapRejected, expectSelectionAvailable } from "../../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию; Rent + Date — длину заезда задаём options.intervalDays, не в spec.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/rent-cottage-order" });
  const created = await createDemoService(client, rentCottageSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];
  const cancelled = new Set<string>();
  const bookOpts = { intervalDays: 3 };

  try {
    // firstSlot для Rent берёт desired window (+intervalDays), не «первый free slot» как единственный источник.
    const order = await bookViaOrderApi(client, created, rentCottageBookingPlan, bookOpts);
    caseIds.push(order.caseId);
    const verifyOpts = { ...bookOpts, ...(order.timePeriod ? { timePeriod: order.timePeriod } : {}) };

    // Повтор того же окна через createOrder — конфликт занятости коттеджа.
    await expectOverlapRejected(client, created, rentCottageBookingPlan, verifyOpts);

    // Отмена в сценарии; затем ресурс снова доступен на интервале.
    for (const caseId of caseIds) {
      await client.cases.cancelCase(caseId, { userMessage: "Проверка восстановления доступности SDK-примером" });
      cancelled.add(caseId);
    }
    await expectSelectionAvailable(client, created, rentCottageBookingPlan, verifyOpts);

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    await deleteDemoService(client, created, { caseIds, alreadyCancelledCaseIds: cancelled });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
