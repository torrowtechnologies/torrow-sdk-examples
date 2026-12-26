import { ServiceType, UsageType, BookingWizardStepKind } from "@torrow/sdk-client";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";

/** Салон: вид стрижки → мастер → время. */
export const salonSpec: DemoServiceSpec = {
  id: "salon",
  story: "Запись на мужскую стрижку к выбранному мастеру.",
  serviceName: "SDK салон",
  serviceType: ServiceType.RegisterOnTime,
  defaultDuration: 600,
  groups: [
    { key: "haircut", name: "Вид стрижки", usageType: UsageType.Specification },
    { key: "master", name: "Мастер", usageType: UsageType.Rent },
  ],
  resources: [
    { key: "haircut", groupKey: "haircut", name: "Мужская стрижка", duration: 1800, price: 1500 },
    { key: "anna", groupKey: "master", name: "Анна", totalAmount: 1 },
    { key: "ivan", groupKey: "master", name: "Иван", totalAmount: 1 },
  ],
  wizardSteps: [
    { kind: BookingWizardStepKind.Resource, groupKey: "haircut" },
    { kind: BookingWizardStepKind.Resource, groupKey: "master" },
    { kind: BookingWizardStepKind.Time },
  ],
};

/** Выбор: стрижка + Анна + первый свободный слот. */
export const salonBookingPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "haircut", resourceKey: "haircut" },
  { kind: BookingWizardStepKind.Resource, groupKey: "master", resourceKey: "anna" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];

/**
 * Init-gate: обязательная скрытая Rent-группа (HiddenStep, `minResources: 1`) без AutoChoice, без bookingProperties и без
 * ресурса → Blocked / InvalidHiddenStep с группой. Необязательную такую группу мастер пропустил бы.
 * Не для полной записи — только `bookings.start`.
 */
export const salonSpecHiddenStep: DemoServiceSpec = {
  id: "salon-hidden-step",
  story: "Услуга с скрытым ресурсным шагом без autoChoice (init-gate).",
  serviceName: "SDK салон hidden-step",
  serviceType: ServiceType.RegisterOnTime,
  defaultDuration: 1800,
  groups: [{ key: "master", name: "Мастер", usageType: UsageType.Rent, minResources: 1, maxResources: 5 }],
  resources: [{ key: "anna", groupKey: "master", name: "Анна", duration: 1800, price: 500, totalAmount: 1 }],
  wizardSteps: [
    { kind: BookingWizardStepKind.Resource, groupKey: "master", hiddenStep: true, autoChoiceResource: false },
    { kind: BookingWizardStepKind.Time },
  ],
};
