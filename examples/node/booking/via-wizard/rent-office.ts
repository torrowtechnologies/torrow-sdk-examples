/**
 * Почасовая аренда переговорной через booking wizard (intervalMinutes: 90).
 * Пределы длины брони на шаге Time (`detail.rangeLimits`) — те же, что даёт `bookingTimeRangeLimits(service)` без мастера.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/rent-office.ts
 */
import { strict as assert } from "node:assert";
import { bookingTimeRangeLimits, BookingWizardStepKind } from "@torrow/sdk-client";
import { createDemoService, deleteDemoService, requireExampleId } from "../../_shared/demo-service.js";
import { rentOfficeBookingPlan, rentOfficeSpec } from "../../_shared/demo-service-specs/rent-office.js";
import { expectOverlapRejected, expectSelectionAvailable } from "../../_shared/book-via-order-api.js";
import { bookViaWizard } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию; Rent + DateTime — длину интервала задаём options.intervalMinutes.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-ts/examples/rent-office-wizard",
  });
  const created = await createDemoService(client, rentOfficeSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];
  const cancelled = new Set<string>();
  const bookOpts = { intervalMinutes: 90 };

  try {
    // Шаг Time: мастер стартует сразу с ответом на шаг ресурса — переговорная А.
    const roomGroupId = created.groupIds.get("room");
    const room = created.resources.get("room-a")?.item;
    if (!roomGroupId || !room) {
      throw new Error("Нет группы или ресурса переговорной.");
    }
    const { step } = await client.bookings.start(
      { service: created.service },
      {
        choice: {
          kind: BookingWizardStepKind.Resource,
          resourceGroupId: roomGroupId,
          resources: [{ resourceId: requireExampleId(room, "room-a"), amount: 1, resource: room }],
        },
      },
    );
    assert.equal(step.kind, BookingWizardStepKind.Time, "следующий шаг — время");

    // Деталь шага и функция дают одно значение: пределы для текущего пользователя. У владельца пределов нет.
    assert.deepEqual(step.detail.rangeLimits, bookingTimeRangeLimits(created.service), "rangeLimits = функция");
    assert.deepEqual(step.detail.rangeLimits, { minDurationSec: 0 }, "владелец бронирует любую длину");

    // desired window 90 мин из options; не «первый free slot» как единственный источник.
    const booked = await bookViaWizard(client, created, rentOfficeBookingPlan, bookOpts);
    caseIds.push(booked.session.caseId!);
    const verifyOpts = { ...bookOpts, ...(booked.timePeriod ? { timePeriod: booked.timePeriod } : {}) };

    // Тот же интервал повторно через createOrder — конфликт.
    await expectOverlapRejected(client, created, rentOfficeBookingPlan, verifyOpts);

    // Отмена в сценарии; затем ресурс снова в getServiceResources.
    for (const caseId of caseIds) {
      await client.cases.cancelCase(caseId, { userMessage: "Проверка восстановления доступности SDK-примером" });
      cancelled.add(caseId);
    }
    await expectSelectionAvailable(client, created, rentOfficeBookingPlan, verifyOpts);

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    await deleteDemoService(client, created, { caseIds, alreadyCancelledCaseIds: cancelled });
  }
}

main().catch((error: unknown) => {
  console.error("booking via-wizard rent-office — FAILED");
  console.error(error);
  process.exit(1);
});
