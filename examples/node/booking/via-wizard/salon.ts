/**
 * Салон через booking wizard: тот же salonSpec/salonBookingPlan, что и via-order-api/salon.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/salon.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { salonBookingPlan, salonSpec } from "../../_shared/demo-service-specs/salon.js";
import {
  expectOverlapRejected,
  expectSelectionAvailable,
  replaceResourceInPlan,
  setServiceOrderQuote,
} from "../../_shared/book-via-order-api.js";
import { bookViaWizard } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию и создать тот же салон, что order-пример (симметрия каналов).
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/salon-wizard" });
  const created = await createDemoService(client, salonSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];
  const cancelled = new Set<string>();

  try {
    // bookViaWizard: plan → create → post-create next; timePeriod — для overlap/alt на том же окне.
    const booked = await bookViaWizard(client, created, salonBookingPlan);
    const caseId = booked.session.caseId!;
    caseIds.push(caseId);
    if (!booked.timePeriod) {
      throw new Error("Заказ салона без timePeriod.");
    }
    const slotOpts = { timePeriod: booked.timePeriod };

    // Повтор той же ленты через createOrder должен дать конфликт занятости Анны.
    await expectOverlapRejected(client, created, salonBookingPlan, slotOpts);

    // Параллельная запись к Ивану на тот же слот; затем квота услуги блокирует повтор.
    const altPlan = replaceResourceInPlan(salonBookingPlan, "anna", "ivan");
    const alt = await bookViaWizard(client, created, altPlan, slotOpts);
    caseIds.push(alt.session.caseId!);

    // Cancel/delete alt в сценарии (не в helper): освобождаем квоту перед orderQuote: 1.
    await client.cases.cancelCase(alt.session.caseId!, {
      userMessage: "Подготовка проверки общей квоты услуги",
    });
    cancelled.add(alt.session.caseId!);
    await client.cases.delete(alt.session.caseId!);
    caseIds.splice(caseIds.indexOf(alt.session.caseId!), 1);
    cancelled.delete(alt.session.caseId!);
    await setServiceOrderQuote(client, created, 1);
    await expectOverlapRejected(client, created, altPlan, slotOpts);

    // Отмена основной записи в сценарии; затем мастер/слот снова доступны.
    for (const id of caseIds) {
      await client.cases.cancelCase(id, { userMessage: "Проверка восстановления доступности SDK-примером" });
      cancelled.add(id);
    }
    await expectSelectionAvailable(client, created, salonBookingPlan, slotOpts);

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    await deleteDemoService(client, created, { caseIds, alreadyCancelledCaseIds: cancelled });
  }
}

main().catch((error: unknown) => {
  console.error("booking via-wizard salon — FAILED");
  console.error(error);
  process.exit(1);
});
