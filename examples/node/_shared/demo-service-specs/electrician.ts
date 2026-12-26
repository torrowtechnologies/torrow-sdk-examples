import { ServiceType, UsageType, BookingWizardStepKind } from "@torrow/sdk-client";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";

/** Выезд электрика: вид работ → время → специалист. */
export const electricianSpec: DemoServiceSpec = {
  id: "electrician",
  story: "Диагностика электропроводки с выездом выбранного специалиста.",
  serviceName: "SDK выезд электрика",
  serviceType: ServiceType.OrderOnTime,
  defaultDuration: 900,
  groups: [
    { key: "work", name: "Вид работ", usageType: UsageType.Specification },
    { key: "electrician", name: "Специалист", usageType: UsageType.Rent },
  ],
  resources: [
    { key: "diagnostics", groupKey: "work", name: "Диагностика", duration: 2700, price: 2000 },
    { key: "alex", groupKey: "electrician", name: "Алексей", totalAmount: 1 },
  ],
  wizardSteps: [
    { kind: BookingWizardStepKind.Resource, groupKey: "work" },
    { kind: BookingWizardStepKind.Time },
    { kind: BookingWizardStepKind.Resource, groupKey: "electrician" },
  ],
};

export const electricianBookingPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "work", resourceKey: "diagnostics" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
  { kind: BookingWizardStepKind.Resource, groupKey: "electrician", resourceKey: "alex" },
];
