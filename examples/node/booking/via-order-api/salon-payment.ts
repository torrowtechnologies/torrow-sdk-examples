/**
 * Платная запись через order API (cash).
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-order-api/salon-payment.ts
 */
import { TicketState } from "@torrow/sdk-client";
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { salonPaymentBookingPlan, salonPaymentSpec } from "../../_shared/demo-service-specs/salon-payment.js";
import { bookViaOrderApi } from "../../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию и создать салон с группой оплаты (Cash, без реального списания).
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/salon-payment-order" });
  const created = await createDemoService(client, salonPaymentSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Plan: стрижка → Анна → слот → cash. Билет владелец читает у участника-потребителя (caseparticipants),
    // не из personalInfo своего Case — см. bookViaOrderApi. Для Cash билет ждёт оплаты, ссылки нет.
    const order = await bookViaOrderApi(client, created, salonPaymentBookingPlan);
    caseIds.push(order.caseId);
    if (order.ticketState !== TicketState.Waiting) {
      throw new Error(`Владелец не нашёл билет в состоянии Waiting (получено ${order.ticketState}).`);
    }
    if (order.paymentUrlAvailable) {
      throw new Error("Для Cash у билета неожиданно есть ссылка оплаты.");
    }
    console.log(
      JSON.stringify({
        result: "OK",
        serviceId: created.serviceId,
        caseId: order.caseId,
        ticketState: order.ticketState,
        paymentUrlAvailable: order.paymentUrlAvailable,
      }),
    );
  } finally {
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
