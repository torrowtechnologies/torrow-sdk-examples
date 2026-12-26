/**
 * Init-gate: обязательная скрытая группа без AutoChoice и без ресурса → Blocked / InvalidHiddenStep на start.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/init-gate-blocked.ts
 */
import { BookingWizardBlockedReason, BookingWizardStatus } from "@torrow/sdk-client";
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import { salonSpecHiddenStep } from "../../_shared/demo-service-specs/salon.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Открыть сессию; spec с hiddenStep и autoChoiceResource: false — не для полной записи.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/bookings-init-gate" });
  const created = await createDemoService(client, salonSpecHiddenStep, { runId: String(Date.now()) });

  try {
    // start всегда с step; обязательная скрытая группа без auto-choice, без поздней привязки (bookingProperties) и без
    // ресурса → Blocked / InvalidHiddenStep. Деталь называет группу: хост с ресурсом из ссылки ответил бы на
    // шаг Resource этой группы.
    const { step, session } = await client.bookings.start({ service: created.service });
    if (step.status !== BookingWizardStatus.Blocked) {
      throw new Error(`Expected Blocked, got ${step.status}`);
    }
    if (step.detail.reason !== BookingWizardBlockedReason.InvalidHiddenStep) {
      throw new Error(`Expected InvalidHiddenStep, got ${step.detail.reason}`);
    }

    if (!step.detail.resourceGroupId) {
      throw new Error("Expected detail.resourceGroupId of the hidden group");
    }

    console.log(
      JSON.stringify({
        reason: step.detail.reason,
        resourceGroupId: step.detail.resourceGroupId,
        resourceGroupName: step.detail.resourceGroupName,
        serviceId: session.serviceId,
      }),
    );
    console.log("bookings init-gate-blocked — OK");
  } finally {
    // Заказов нет — только resources + service из created.
    await deleteDemoService(client, created);
  }
}

main().catch((error: unknown) => {
  console.error("bookings init-gate-blocked — FAILED");
  console.error(error);
  process.exit(1);
});
