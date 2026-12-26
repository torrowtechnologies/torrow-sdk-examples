import { BookingWizardStepKind, ServiceType, UsageType } from "@torrow/sdk-client";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";

/**
 * Автовыбор и поздняя привязка: видимый шаг «Мастер» с `AutoChoiceResource` (лимиты 1/1) и видимый шаг
 * «Кабинет» — группа с `bookingProperties` без автовыбора. Оба шага мастер записи возвращает хосту с
 * `anyResourceAllowed: true`: пользователь выбирает «любой ресурс» или конкретный.
 */
export const autoChoiceResourceSpec: DemoServiceSpec = {
  id: "auto-choice-resource",
  story: "Запись на консультацию: мастера и кабинет можно выбрать самому или оставить выбор сервису.",
  serviceName: "SDK автовыбор ресурса",
  serviceType: ServiceType.RegisterOnTime,
  defaultDuration: 1800,
  groups: [
    { key: "master", name: "Мастер", usageType: UsageType.Rent, minResources: 1, maxResources: 1 },
    {
      key: "room",
      name: "Кабинет",
      usageType: UsageType.Rent,
      minResources: 1,
      maxResources: 1,
      bookingProperties: {},
    },
  ],
  resources: [
    { key: "anna", groupKey: "master", name: "Анна", totalAmount: 1 },
    { key: "ivan", groupKey: "master", name: "Иван", totalAmount: 1 },
    { key: "room1", groupKey: "room", name: "Кабинет 1", totalAmount: 1 },
  ],
  wizardSteps: [
    { kind: BookingWizardStepKind.Resource, groupKey: "master", autoChoiceResource: true },
    { kind: BookingWizardStepKind.Resource, groupKey: "room" },
    { kind: BookingWizardStepKind.Time },
  ],
};

/** Конкретный мастер (Анна) и первый свободный слот; кабинет — «любой» (см. `anyResourceGroupKeys` примера). */
export const autoChoiceResourceConcretePlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "master", resourceKey: "anna" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];

/** «Любой» мастер и «любой» кабинет: из плана нужно только время. */
export const autoChoiceResourceAnyPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];
