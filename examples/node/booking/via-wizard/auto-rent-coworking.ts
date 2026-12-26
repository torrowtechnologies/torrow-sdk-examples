/**
 * Авто-аренда коворкинга через booking wizard (intervalMinutes: 120).
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/auto-rent-coworking.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import {
  autoRentCoworkingBookingPlan,
  autoRentCoworkingSpec,
} from "../../_shared/demo-service-specs/auto-rent-coworking.js";
import { expectOverlapRejected } from "../../_shared/book-via-order-api.js";
import { bookViaWizard } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию; AutoRent — сначала интервал, затем свободное место (время до ресурса).
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-ts/examples/auto-rent-coworking-wizard",
  });
  const created = await createDemoService(client, autoRentCoworkingSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];
  const bookOpts = { intervalMinutes: 120 };

  try {
    // desired window 120 мин; wizard шаги идут Time → Resource по expand услуги.
    const booked = await bookViaWizard(client, created, autoRentCoworkingBookingPlan, bookOpts);
    caseIds.push(booked.session.caseId!);
    const verifyOpts = { ...bookOpts, ...(booked.timePeriod ? { timePeriod: booked.timePeriod } : {}) };

    // Повтор того же окна и места — конфликт.
    await expectOverlapRejected(client, created, autoRentCoworkingBookingPlan, verifyOpts);

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("booking via-wizard auto-rent-coworking — FAILED");
  console.error(error);
  process.exit(1);
});
