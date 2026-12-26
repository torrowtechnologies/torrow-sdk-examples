/**
 * Перенос созданного заказа на свободный слот из listSlots через client.bookings.changeOrder.
 * Услуга и запись — salonSpec + plan; мастер записи проверяет слоты до записи (updateorderinfo).
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/salon-reschedule.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { salonBookingPlan, salonSpec } from "../../_shared/demo-service-specs/salon.js";
import { bookViaWizard, pickLaterRescheduleSlot } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию и создать салон для записи.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/salon-reschedule-wizard" });
  const created = await createDemoService(client, salonSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Сначала обычная запись через wizard до create.
    const booked = await bookViaWizard(client, created, salonBookingPlan);
    caseIds.push(booked.session.caseId!);

    // Следующий свободный слот переноса; changeOrder обновляет и session.selection, и заказ.
    const shifted = await pickLaterRescheduleSlot(client, booked.session);
    const { session, caseItem } = await client.bookings.changeOrder(booked.session, {
      timePeriod: shifted,
    });
    if (session.selection.timePeriod?.from.getTime() !== shifted.from.getTime()) {
      throw new Error("session timePeriod not updated after reschedule");
    }
    if (caseItem.beginDate?.getTime() !== shifted.from.getTime()) {
      throw new Error("order beginDate not updated after reschedule");
    }

    console.log(JSON.stringify({ caseId: caseItem.id, shiftedFrom: shifted.from.toISOString() }));
    console.log("bookings salon-reschedule-via-wizard — OK");
  } finally {
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("bookings salon-reschedule-via-wizard — FAILED");
  console.error(error);
  process.exit(1);
});
