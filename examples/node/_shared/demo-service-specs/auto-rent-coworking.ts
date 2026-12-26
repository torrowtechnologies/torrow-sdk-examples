import { ServiceType, UsageType, BookingWizardStepKind } from "@torrow/sdk-client";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";

/** Авто-аренда рабочего места: время → ресурс. */
export const autoRentCoworkingSpec: DemoServiceSpec = {
  id: "auto-rent-coworking",
  story: "Автоматическая аренда рабочего места в коворкинге.",
  serviceName: "SDK авто-аренда коворкинга",
  serviceType: ServiceType.AutoRent,
  groups: [{ key: "desk", name: "Рабочее место", usageType: UsageType.Rent }],
  resources: [{ key: "desk-17", groupKey: "desk", name: "Место 17", duration: 3600, price: 350, totalAmount: 1 }],
  wizardSteps: [{ kind: BookingWizardStepKind.Time }, { kind: BookingWizardStepKind.Resource, groupKey: "desk" }],
};

export const autoRentCoworkingBookingPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
  { kind: BookingWizardStepKind.Resource, groupKey: "desk", resourceKey: "desk-17" },
];
