import {
  ServiceType,
  SessionPrecisionType,
  TimeStepUiMode,
  UsageType,
  BookingWizardStepKind,
} from "@torrow/sdk-client";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";

/** Почасовая аренда переговорной. intervalMinutes — в options bookViaOrderApi. */
export const rentOfficeSpec: DemoServiceSpec = {
  id: "rent-office",
  story: "Аренда переговорной комнаты на полтора часа.",
  serviceName: "SDK аренда переговорной",
  serviceType: ServiceType.Rent,
  sessionPrecisionType: SessionPrecisionType.DateTime,
  expectedTimeStepUiMode: TimeStepUiMode.SelectTimeRange,

  // Клиент бронирует от 1 до 3 часов; владелец и менеджер услуги — любой длины.
  minSessionDuration: 3600,
  maxSessionDuration: 3 * 3600,
  groups: [{ key: "room", name: "Переговорная", usageType: UsageType.Rent }],
  resources: [{ key: "room-a", groupKey: "room", name: "Переговорная А", duration: 3600, price: 1000, totalAmount: 1 }],
  wizardSteps: [{ kind: BookingWizardStepKind.Resource, groupKey: "room" }, { kind: BookingWizardStepKind.Time }],
};

export const rentOfficeBookingPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "room", resourceKey: "room-a" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];
