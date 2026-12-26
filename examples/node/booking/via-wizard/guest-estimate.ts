/**
 * Гостевой estimatePrice: админ готовит публичную услугу, гость без Bearer считает цену.
 * Гость не вызывает bookViaWizard (нет профиля / create не нужен).
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/guest-estimate.ts
 */
import { BookingPriceAccuracy, BookingWizardStepKind, TorrowClient, PublicityType } from "@torrow/sdk-client";
import { createDemoService, deleteDemoService, requireExampleId } from "../../_shared/demo-service.js";
import { simpleRegisterSpec } from "../../_shared/demo-service-specs/simple-register.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

const PUBLIC_AVAILABLE = PublicityType.PublicAvailable;

async function main(): Promise<void> {
  // Админ: сессия + простая RegisterOnTime (не salon — одна Rent-группа).
  const { client: admin } = await openExampleAuthSession({
    userAgent: "torrow-sdk-ts/examples/bookings-guest-est",
  });
  const created = await createDemoService(admin, simpleRegisterSpec, { runId: String(Date.now()) });

  try {
    // Публичность нужна, чтобы гостевой клиент без Bearer мог start по serviceId.
    await admin.services.updatePublicity(created.serviceId, PUBLIC_AVAILABLE);
    const resourceGroupId = created.groupIds.get("master");
    const resource = created.resources.get("master")?.item;
    if (!resourceGroupId || !resource) {
      throw new Error("Нет groupId/resource master.");
    }
    const resourceId = requireExampleId(resource, "master");

    // Гость: start+ResourceChoice → async estimatePrice → { session, price }.
    const guest = new TorrowClient({});
    const { session } = await guest.bookings.start(
      { serviceId: created.serviceId },
      {
        choice: {
          kind: BookingWizardStepKind.Resource,
          resourceGroupId,
          resources: [{ resourceId, amount: 1, resource }],
        },
      },
    );
    const { price: quote } = await guest.bookings.estimatePrice(session);
    console.log(
      JSON.stringify({
        accuracy: quote.accuracy,
        total: quote.total,
        serviceId: created.serviceId,
        note: "guest client has no Bearer",
      }),
    );

    // accuracy должен быть одним из известных уровней enum.
    if (
      quote.accuracy !== BookingPriceAccuracy.Incomplete &&
      quote.accuracy !== BookingPriceAccuracy.PreliminaryMinimum &&
      quote.accuracy !== BookingPriceAccuracy.Complete
    ) {
      throw new Error(`unexpected accuracy ${quote.accuracy}`);
    }
    console.log("bookings guest-estimate — OK");
  } finally {
    // Cleanup всегда от админа: у гостя нет прав на удаление.
    await deleteDemoService(admin, created);
  }
}

main().catch((error: unknown) => {
  console.error("bookings guest-estimate — FAILED");
  console.error(error);
  process.exit(1);
});
