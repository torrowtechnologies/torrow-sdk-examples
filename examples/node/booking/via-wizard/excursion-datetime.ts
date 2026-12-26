/**
 * Экскурсия на дату и время через booking wizard.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/excursion-datetime.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import {
  excursionDatetimeBookingPlan,
  excursionDatetimeSpec,
} from "../../_shared/demo-service-specs/excursion-datetime.js";
import { bookViaWizard } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию; RegisterOnTime + DateTime → UI-режим selectTimeBegin.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-ts/examples/excursion-datetime-wizard",
  });
  const created = await createDemoService(client, excursionDatetimeSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Plan только time/firstSlot; длительность берётся из defaultDuration услуги.
    const booked = await bookViaWizard(client, created, excursionDatetimeBookingPlan);
    caseIds.push(booked.session.caseId!);

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseId: booked.session.caseId }));
  } finally {
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("booking via-wizard excursion-datetime — FAILED");
  console.error(error);
  process.exit(1);
});
