/**
 * Переговорная + проектор (intervalMinutes: 90).
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-order-api/rent-office-equipment.ts
 */
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import {
  rentOfficeEquipmentBookingPlan,
  rentOfficeEquipmentSpec,
} from "../../_shared/demo-service-specs/rent-office-equipment.js";
import { bookViaOrderApi, expectOverlapRejected } from "../../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию; проектор зависит от комнаты через requiresResourceKey.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-ts/examples/rent-office-equipment-order",
  });
  const created = await createDemoService(client, rentOfficeEquipmentSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];
  const bookOpts = { intervalMinutes: 90 };

  try {
    // Порядок plan: комната → проектор → время; create создаёт ресурсы в том же порядке.
    const order = await bookViaOrderApi(client, created, rentOfficeEquipmentBookingPlan, bookOpts);
    caseIds.push(order.caseId);
    const verifyOpts = { ...bookOpts, ...(order.timePeriod ? { timePeriod: order.timePeriod } : {}) };

    // Повтор того же набора на интервале — конфликт занятости.
    await expectOverlapRejected(client, created, rentOfficeEquipmentBookingPlan, verifyOpts);
    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
