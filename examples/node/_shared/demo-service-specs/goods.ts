import { ServiceType, UsageType, BookingWizardStepKind } from "@torrow/sdk-client";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";

/** Магазин: товары с количеством → время доставки. */
export const goodsSpec: DemoServiceSpec = {
  id: "goods",
  story: "Заказ кофе и двух упаковок фильтров с выбором времени доставки.",
  serviceName: "SDK заказ товаров",
  serviceType: ServiceType.OrderOnTime,
  defaultDuration: 1800,
  groups: [
    {
      key: "goods",
      name: "Товары",
      usageType: UsageType.Sale,
      minResources: 1,
      maxResources: 5,
      maxTotalAmount: 10,
    },
  ],
  resources: [
    { key: "coffee", groupKey: "goods", name: "Кофе", price: 900, totalAmount: 20 },
    { key: "filters", groupKey: "goods", name: "Фильтры", price: 250, totalAmount: 30 },
  ],
  wizardSteps: [{ kind: BookingWizardStepKind.Resource, groupKey: "goods" }, { kind: BookingWizardStepKind.Time }],
};

export const goodsBookingPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "goods", resourceKey: "coffee", amount: 1 },
  { kind: BookingWizardStepKind.Resource, groupKey: "goods", resourceKey: "filters", amount: 2 },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];
