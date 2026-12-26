/**
 * Почасовая аренда переговорной (intervalMinutes: 90).
 * Пределы длины брони без мастера записи — `bookingTimeRangeLimits(service)`: клиент бронирует от 1 до 3 часов, а
 * владелец услуги — любой длины. Пределы считаются для того, от чьего имени прочитана услуга.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-order-api/rent-office.ts
 */
import { strict as assert } from "node:assert";
import { bookingTimeRangeLimits, PublicityType, TorrowClient } from "@torrow/sdk-client";
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { rentOfficeBookingPlan, rentOfficeSpec } from "../../_shared/demo-service-specs/rent-office.js";
import { bookViaOrderApi, expectOverlapRejected, expectSelectionAvailable } from "../../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

/** Длина в секундах — подпись в часах: 3600 → «1 ч». */
function hoursLabel(seconds: number): string {
  return `${seconds / 3600} ч`;
}

async function main(): Promise<void> {
  // Открыть сессию; Rent + DateTime — длину интервала задаём options.intervalMinutes.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/rent-office-order" });
  const created = await createDemoService(client, rentOfficeSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];
  const cancelled = new Set<string>();
  const bookOpts = { intervalMinutes: 90 };

  try {
    // Пределы для владельца: услуга уже прочитана от его имени, функция запросов не делает. У владельца полное право
    // на заказы услуги, поэтому длину брони ему не ограничивают.
    const ownerLimits = bookingTimeRangeLimits(created.service);
    assert.deepEqual(ownerLimits, { minDurationSec: 0 }, "владелец бронирует любую длину");

    // Пределы для клиента: гость без входа читает публичную услугу и получает пределы услуги — 1–3 часа.
    await client.services.updatePublicity(created.serviceId, PublicityType.PublicAvailable);
    const guest = new TorrowClient({});
    const guestService = await guest.services.get(created.serviceId);
    const guestLimits = bookingTimeRangeLimits(guestService);
    assert.deepEqual(guestLimits, { minDurationSec: 3600, maxDurationSec: 3 * 3600 }, "гостю — пределы услуги");

    // Подпись, как её показывает витрина; undefined — длину не выбирают (режим одного слота).
    if (guestLimits) {
      const upTo = guestLimits.maxDurationSec ? ` до ${hoursLabel(guestLimits.maxDurationSec)}` : "";
      console.log(`Можно забронировать от ${hoursLabel(guestLimits.minDurationSec)}${upTo}`);
    }

    const order = await bookViaOrderApi(client, created, rentOfficeBookingPlan, bookOpts);
    caseIds.push(order.caseId);
    const verifyOpts = { ...bookOpts, ...(order.timePeriod ? { timePeriod: order.timePeriod } : {}) };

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
  console.error(error);
  process.exit(1);
});
