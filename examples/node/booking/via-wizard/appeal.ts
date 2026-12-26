/**
 * Заявка Appeal через booking wizard (пустой plan).
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/appeal.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { appealBookingPlan, appealSpec } from "../../_shared/demo-service-specs/appeal.js";
import { bookViaWizard } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию и создать Appeal без групп/шагов времени (тот же appealSpec, что via-order-api).
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/appeal-wizard" });
  const created = await createDemoService(client, appealSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Пустой plan: ReadyToCreate без resource/time; время согласует исполнитель позже.
    const booked = await bookViaWizard(client, created, appealBookingPlan);
    caseIds.push(booked.session.caseId!);

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseId: booked.session.caseId }));
  } finally {
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("booking via-wizard appeal — FAILED");
  console.error(error);
  process.exit(1);
});
