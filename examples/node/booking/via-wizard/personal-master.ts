/**
 * Персональный мастер (orderQuote: 1) через booking wizard.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/personal-master.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { personalMasterBookingPlan, personalMasterSpec } from "../../_shared/demo-service-specs/personal-master.js";
import { expectOverlapRejected, expectSelectionAvailable } from "../../_shared/book-via-order-api.js";
import { bookViaWizard } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию; orderQuote: 1 ограничивает всю услугу без отдельного ресурса мастера.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-ts/examples/personal-master-wizard",
  });
  const created = await createDemoService(client, personalMasterSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];
  const cancelled = new Set<string>();

  try {
    // Plan: вид стрижки → firstSlot; квота услуги уже 1 в spec.
    const booked = await bookViaWizard(client, created, personalMasterBookingPlan);
    caseIds.push(booked.session.caseId!);
    const slotOpts = booked.timePeriod ? { timePeriod: booked.timePeriod } : undefined;

    // Вторая запись на тот же слот должна быть отклонена из-за квоты услуги.
    await expectOverlapRejected(client, created, personalMasterBookingPlan, slotOpts);

    // Отмена в сценарии; затем слот снова в FreeTimeSlots.
    for (const caseId of caseIds) {
      await client.cases.cancelCase(caseId, { userMessage: "Проверка восстановления доступности SDK-примером" });
      cancelled.add(caseId);
    }
    await expectSelectionAvailable(client, created, personalMasterBookingPlan, slotOpts);

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    await deleteDemoService(client, created, { caseIds, alreadyCancelledCaseIds: cancelled });
  }
}

main().catch((error: unknown) => {
  console.error("booking via-wizard personal-master — FAILED");
  console.error(error);
  process.exit(1);
});
