import { ServiceType, UsageType, BookingWizardStepKind } from "@torrow/sdk-client";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";

/** Персональный мастер с orderQuote: 1. */
export const personalMasterSpec: DemoServiceSpec = {
  id: "personal-master",
  story: "Персональный мастер принимает одного клиента одновременно.",
  serviceName: "SDK персональный мастер",
  serviceType: ServiceType.RegisterOnTime,
  defaultDuration: 600,
  orderQuote: 1,
  groups: [{ key: "haircut", name: "Вид стрижки", usageType: UsageType.Specification }],
  resources: [{ key: "haircut", groupKey: "haircut", name: "Стрижка", duration: 1800, price: 1200 }],
  wizardSteps: [{ kind: BookingWizardStepKind.Resource, groupKey: "haircut" }, { kind: BookingWizardStepKind.Time }],
};

export const personalMasterBookingPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "haircut", resourceKey: "haircut" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];
