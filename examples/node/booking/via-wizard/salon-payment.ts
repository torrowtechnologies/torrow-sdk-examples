/**
 * Платная запись через booking wizard (cash).
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/salon-payment.ts
 */
import { TicketState } from "@torrow/sdk-client";
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { salonPaymentBookingPlan, salonPaymentSpec } from "../../_shared/demo-service-specs/salon-payment.js";
import { bookViaWizard } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию и создать салон с группой оплаты (Cash, без реального списания).
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-ts/examples/salon-payment-wizard",
  });
  const created = await createDemoService(client, salonPaymentSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Plan: стрижка → Анна → слот → cash; wizard доходит до Payment-шага по plan.
    const booked = await bookViaWizard(client, created, salonPaymentBookingPlan);
    caseIds.push(booked.session.caseId!);

    // Билет принадлежит участнику-потребителю, а не заказу: сервер строит personalInfo из участия того, кто
    // читает, поэтому у владельца услуги cases.get(...).personalInfo.ticketResource пуст и getTicketPaymentUrl
    // даёт undefined. Владелец находит билет у участника Consumer в GET /cases/{id}/caseparticipants.
    const ticket = await client.cases.getConsumerTicket(booked.session.caseId!);

    // Cash: билет создан сразу и ждёт оплаты на месте, ссылки оплаты нет.
    if (ticket?.state !== TicketState.Waiting) {
      throw new Error(`Владелец не нашёл билет в состоянии Waiting (получено ${ticket?.state}).`);
    }
    if (ticket.paymentUrl) {
      throw new Error("Для Cash у билета неожиданно есть ссылка оплаты.");
    }
    console.log(
      JSON.stringify({
        result: "OK",
        serviceId: created.serviceId,
        caseId: booked.session.caseId,
        ticketState: ticket.state,
        paymentProviderType: ticket.paymentProviderType,
        paymentUrlAvailable: Boolean(ticket.paymentUrl),
      }),
    );
  } finally {
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("booking via-wizard salon-payment — FAILED");
  console.error(error);
  process.exit(1);
});
