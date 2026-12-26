/**
 * Экскурсия на дату через booking wizard.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/excursion-date.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { excursionDateBookingPlan, excursionDateSpec } from "../../_shared/demo-service-specs/excursion-date.js";
import { bookViaWizard } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию; RegisterOnTime + Date → UI-режим selectDateBegin (assertCreatedDemoService).
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-ts/examples/excursion-date-wizard",
  });
  const created = await createDemoService(client, excursionDateSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Plan только time/firstSlot; групп и ресурсов нет — listSlots даёт календарный день.
    const booked = await bookViaWizard(client, created, excursionDateBookingPlan);
    caseIds.push(booked.session.caseId!);

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseId: booked.session.caseId }));
  } finally {
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("booking via-wizard excursion-date — FAILED");
  console.error(error);
  process.exit(1);
});
