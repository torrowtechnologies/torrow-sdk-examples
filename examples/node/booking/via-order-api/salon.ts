/**
 * Салон через order API: тот же salonSpec/salonBookingPlan, что и via-wizard/salon.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-order-api/salon.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { salonBookingPlan, salonSpec } from "../../_shared/demo-service-specs/salon.js";
import {
  bookViaOrderApi,
  expectOverlapRejected,
  expectSelectionAvailable,
  replaceResourceInPlan,
  setServiceOrderQuote,
} from "../../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию и создать временный салон (стрижка + два мастера).
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/salon-order" });
  const created = await createDemoService(client, salonSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];
  const cancelled = new Set<string>();

  try {
    // Записать к Анне на первый свободный слот; интервал нужен для overlap/alt на том же окне.
    const order = await bookViaOrderApi(client, created, salonBookingPlan);
    caseIds.push(order.caseId);
    if (!order.timePeriod) {
      throw new Error("Заказ салона без timePeriod.");
    }
    const slotOpts = { timePeriod: order.timePeriod };

    // Повтор той же ленты выбора должен дать конфликт занятости Анны.
    await expectOverlapRejected(client, created, salonBookingPlan, slotOpts);

    // Параллельная запись к Ивану на тот же слот должна пройти; затем квота услуги блокирует повтор.
    const altPlan = replaceResourceInPlan(salonBookingPlan, "anna", "ivan");
    const alt = await bookViaOrderApi(client, created, altPlan, slotOpts);
    caseIds.push(alt.caseId);
    await client.cases.cancelCase(alt.caseId, {
      userMessage: "Подготовка проверки общей квоты услуги",
    });
    cancelled.add(alt.caseId);
    await client.cases.delete(alt.caseId);
    caseIds.splice(caseIds.indexOf(alt.caseId), 1);
    cancelled.delete(alt.caseId);
    await setServiceOrderQuote(client, created, 1);
    await expectOverlapRejected(client, created, altPlan, slotOpts);

    // Отмена основной записи в сценарии; затем мастер/слот снова доступны.
    for (const caseId of caseIds) {
      await client.cases.cancelCase(caseId, { userMessage: "Проверка восстановления доступности SDK-примером" });
      cancelled.add(caseId);
    }
    await expectSelectionAvailable(client, created, salonBookingPlan, slotOpts);

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    // Resource/Service из created; caseIds — отдельно; уже отменённые case не cancel повторно.
    await deleteDemoService(client, created, { caseIds, alreadyCancelledCaseIds: cancelled });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
