/**
 * Пропуск необязательной группы ресурсов в мастере записи и в созданном заказе (bookings.next, changeOrder).
 * Группа «Допуслуги» необязательна (minResources = 0): ответ `{ resources: [] }` её пропускает, выбор ресурса снимает
 * отметку пропуска; администратор добавляет группу в созданный заказ и снова её убирает.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/optional-group-skip.ts
 */
import { strict as assert } from "node:assert";
import { BookingWizardStepKind, ServiceType, UsageType } from "@torrow/sdk-client";
import {
  createDemoService,
  deleteDemoService,
  DemoBookingTimePick,
  type DemoBookingPlan,
  type DemoServiceSpec,
} from "../../_shared/demo-service.js";
import { bookViaWizard } from "../../_shared/book-via-wizard.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

/** Мастер обязателен, допуслуги — нет. */
const spec: DemoServiceSpec = {
  id: "optional-group",
  story: "Запись к мастеру с необязательной допуслугой.",
  serviceName: "SDK необязательная группа",
  serviceType: ServiceType.RegisterOnTime,
  defaultDuration: 1800,
  groups: [
    { key: "master", name: "Мастер", usageType: UsageType.Rent, minResources: 1, maxResources: 1 },
    { key: "extras", name: "Допуслуги", usageType: UsageType.Sale, minResources: 0, maxResources: 1 },
  ],
  resources: [
    { key: "anna", groupKey: "master", name: "Анна", totalAmount: 1, price: 500 },
    { key: "coffee", groupKey: "extras", name: "Кофе", price: 100 },
  ],
  wizardSteps: [
    { kind: BookingWizardStepKind.Resource, groupKey: "master" },
    { kind: BookingWizardStepKind.Resource, groupKey: "extras" },
    { kind: BookingWizardStepKind.Time },
  ],
};

/** Запись без допуслуги: в плане нет ресурса группы «Допуслуги» — шаг отвечается пропуском. */
const planWithoutExtras: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "master", resourceKey: "anna" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/optional-group-skip" });
  const created = await createDemoService(client, spec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    const masterId = created.groupIds.get("master")!;
    const extrasId = created.groupIds.get("extras")!;
    const annaId = created.resources.get("anna")!.item.id!;
    const coffeeId = created.resources.get("coffee")!.item.id!;

    // 1. Пропуск группы в мастере: отметка в выборе, следующий шаг — время.
    const started = await client.bookings.start({ serviceId: created.serviceId });
    const withMaster = await client.bookings.next(started.session, {
      kind: BookingWizardStepKind.Resource,
      resourceGroupId: masterId,
      resources: [{ resourceId: annaId }],
    });
    assert.equal(withMaster.step.kind, BookingWizardStepKind.Resource, "следующий шаг — допуслуги");
    const skipped = await client.bookings.next(withMaster.session, {
      kind: BookingWizardStepKind.Resource,
      resourceGroupId: extrasId,
      resources: [],
    });
    assert.deepEqual(skipped.session.selection.skippedResourceGroupIds, [extrasId], "группа отмечена пропущенной");
    assert.equal(skipped.step.kind, BookingWizardStepKind.Time, "после пропуска — шаг времени");
    console.log("пропуск необязательной группы: skippedResourceGroupIds — OK");

    // 2. Выбор ресурса после пропуска снимает отметку.
    const chosen = await client.bookings.next(skipped.session, {
      kind: BookingWizardStepKind.Resource,
      resourceGroupId: extrasId,
      resources: [{ resourceId: coffeeId }],
    });
    assert.ok(!chosen.session.selection.skippedResourceGroupIds?.includes(extrasId), "отметка пропуска снята");
    console.log("выбор ресурса после пропуска снимает отметку — OK");

    // 3. Запись с пропущенной группой: в заказе нет строк группы.
    const booked = await bookViaWizard(client, created, planWithoutExtras);
    const caseId = booked.session.caseId!;
    caseIds.push(caseId);
    const groupsOf = async () =>
      ((await client.cases.get(caseId)).bookingResourceList ?? []).map((row) => row.resourceGroupId);
    assert.ok(!(await groupsOf()).includes(extrasId), "в заказе нет строк пропущенной группы");
    assert.ok(booked.session.selection.skippedResourceGroupIds?.includes(extrasId), "пропуск сохранён в выборе");
    console.log("заказ без строк пропущенной группы — OK");

    // 4. Администратор добавляет допуслугу в созданный заказ и снова её убирает (право UpdateOrder на заказ).
    const added = await client.bookings.changeOrder(booked.session, {
      resourceGroups: [{ resourceGroupId: extrasId, resources: [{ resourceId: coffeeId }] }],
    });
    assert.ok((await groupsOf()).includes(extrasId), "допуслуга добавлена в заказ");
    const removed = await client.bookings.changeOrder(added.session, {
      resourceGroups: [{ resourceGroupId: extrasId, resources: [] }],
    });
    assert.ok(!(await groupsOf()).includes(extrasId), "допуслуга убрана из заказа");
    assert.ok(removed.session.selection.skippedResourceGroupIds?.includes(extrasId), "группа снова пропущена");
    console.log("добавление и пропуск группы в созданном заказе — OK");

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    // Очистка всех сущностей, созданных сценарием: заказ, ресурсы и услуга.
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error("bookings optional-group-skip-via-wizard — FAILED");
  console.error(error);
  process.exit(1);
});
