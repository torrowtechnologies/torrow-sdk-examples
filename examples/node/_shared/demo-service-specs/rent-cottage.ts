import {
  ServiceType,
  SessionPrecisionType,
  TimeStepUiMode,
  UsageType,
  BookingWizardStepKind,
} from "@torrow/sdk-client";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";

/** Посуточная аренда коттеджа (Date). Интервал дней — в options bookViaOrderApi. */
export const rentCottageSpec: DemoServiceSpec = {
  id: "rent-cottage",
  story: "Посуточная аренда загородного коттеджа на три календарных дня.",
  serviceName: "SDK посуточная аренда коттеджа",
  serviceType: ServiceType.Rent,
  sessionPrecisionType: SessionPrecisionType.Date,
  expectedTimeStepUiMode: TimeStepUiMode.SelectDateRange,
  groups: [{ key: "cottage", name: "Коттедж", usageType: UsageType.Rent }],
  resources: [
    {
      key: "forest-cottage",
      groupKey: "cottage",
      name: "Коттедж у леса",
      duration: 24 * 60 * 60,
      price: 12_000,
      totalAmount: 1,
    },
  ],
  wizardSteps: [{ kind: BookingWizardStepKind.Resource, groupKey: "cottage" }, { kind: BookingWizardStepKind.Time }],
};

export const rentCottageBookingPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "cottage", resourceKey: "forest-cottage" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];
