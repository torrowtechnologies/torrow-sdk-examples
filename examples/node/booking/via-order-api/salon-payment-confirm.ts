/**
 * Заказ с оплатой наличными (cash): владелец подтверждает получение оплаты, затем снимает подтверждение.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-order-api/salon-payment-confirm.ts
 */
import { CaseParticipantState, TicketState } from "@torrow/sdk-client";
import { createDemoService, deleteDemoService, resolveDemoProfileId } from "../../_shared/demo-service.js";
import { salonPaymentBookingPlan, salonPaymentSpec } from "../../_shared/demo-service-specs/salon-payment.js";
import { bookViaOrderApi } from "../../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию и создать салон с группой оплаты (Cash, без реального списания).
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/salon-payment-confirm" });
  const created = await createDemoService(client, salonPaymentSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // 1. Заказ с оплатой наличными: билет ждёт оплаты, ссылки оплаты нет.
    const order = await bookViaOrderApi(client, created, salonPaymentBookingPlan);
    caseIds.push(order.caseId);
    const ticket = await client.cases.getConsumerTicket(order.caseId);
    if (!ticket?.ticketResourceId || !ticket.caseParticipantId || ticket.state !== TicketState.Waiting) {
      throw new Error(`У заказа нет билета в состоянии Waiting (получено ${ticket?.state}).`);
    }

    // Владелец принимает деньги от своего профиля; уведомления клиенту в примере не нужны.
    const input = { ticket, profileId: await resolveDemoProfileId(client) };
    const options = { isNeedAnnouncement: false };

    // 2. Владелец подтверждает получение наличных: билет → Paid, участник Booking → Registered.
    const confirmed = await client.cases.confirmPayment(order.caseId, input, options);
    if (confirmed.ticket.state !== TicketState.Paid || confirmed.participantState !== CaseParticipantState.Registered) {
      throw new Error(`После подтверждения: билет ${confirmed.ticket.state}, участник ${confirmed.participantState}.`);
    }

    // 3. Владелец снимает подтверждение (возврат): билет снова ждёт оплаты, участник остаётся Registered.
    const revoked = await client.cases.revokePaymentConfirmation(order.caseId, input, options);
    if (revoked.ticket.state !== TicketState.Waiting || revoked.participantState !== CaseParticipantState.Registered) {
      throw new Error(`После снятия оплаты: билет ${revoked.ticket.state}, участник ${revoked.participantState}.`);
    }

    console.log(
      JSON.stringify({
        result: "OK",
        serviceId: created.serviceId,
        caseId: order.caseId,
        ticketStates: [ticket.state, confirmed.ticket.state, revoked.ticket.state],
        participantState: revoked.participantState,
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
