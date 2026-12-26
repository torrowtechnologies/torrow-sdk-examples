import { ServiceType, UsageType, BookingWizardStepKind } from "@torrow/sdk-client";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";

/**
 * Простая RegisterOnTime с одной Rent-группой (guest-estimate и лёгкие wizard-демо).
 * Не salon: без Specification / второго мастера.
 */
export const simpleRegisterSpec: DemoServiceSpec = {
  id: "simple-register",
  story: "Временная услуга примера client.bookings с одним ресурсом.",
  serviceName: "SDK bookings demo",
  serviceType: ServiceType.RegisterOnTime,
  defaultDuration: 1800,
  groups: [{ key: "master", name: "Мастер", usageType: UsageType.Rent, minResources: 0, maxResources: 5 }],
  resources: [{ key: "master", groupKey: "master", name: "Мастер", duration: 1800, price: 500, totalAmount: 1 }],
  wizardSteps: [{ kind: BookingWizardStepKind.Resource, groupKey: "master" }, { kind: BookingWizardStepKind.Time }],
};

export const simpleRegisterBookingPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "master", resourceKey: "master" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];
