import { ServiceType, UsageType, BookingWizardStepKind } from "@torrow/sdk-client";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";

/** Переговорная + проектор (requiresResourceKey). */
export const rentOfficeEquipmentSpec: DemoServiceSpec = {
  id: "rent-office-equipment",
  story: "Аренда переговорной с проектором, доступным только для выбранной комнаты.",
  serviceName: "SDK переговорная с оборудованием",
  serviceType: ServiceType.Rent,
  groups: [
    { key: "room", name: "Помещение", usageType: UsageType.Rent },
    { key: "equipment", name: "Оборудование", usageType: UsageType.Rent },
  ],
  resources: [
    { key: "room-a", groupKey: "room", name: "Переговорная А", totalAmount: 1 },
    {
      key: "projector-a",
      groupKey: "equipment",
      name: "Проектор А",
      price: 500,
      totalAmount: 1,
      requiresResourceKey: "room-a",
    },
  ],
  wizardSteps: [
    { kind: BookingWizardStepKind.Resource, groupKey: "room" },
    { kind: BookingWizardStepKind.Resource, groupKey: "equipment" },
    { kind: BookingWizardStepKind.Time },
  ],
};

export const rentOfficeEquipmentBookingPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "room", resourceKey: "room-a" },
  { kind: BookingWizardStepKind.Resource, groupKey: "equipment", resourceKey: "projector-a" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];
