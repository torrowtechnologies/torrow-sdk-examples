import { ServiceType, SessionPrecisionType, TimeStepUiMode, BookingWizardStepKind } from "@torrow/sdk-client";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";

/** Экскурсия с точным началом. */
export const excursionDatetimeSpec: DemoServiceSpec = {
  id: "excursion-datetime",
  story: "Запись на вечернюю экскурсию с выбором точной даты и времени начала.",
  serviceName: "SDK экскурсия на дату и время",
  serviceType: ServiceType.RegisterOnTime,
  sessionPrecisionType: SessionPrecisionType.DateTime,
  expectedTimeStepUiMode: TimeStepUiMode.SelectTimeBegin,
  defaultDuration: 2 * 60 * 60,
  servicePrice: 3_000,
  groups: [],
  resources: [],
  wizardSteps: [{ kind: BookingWizardStepKind.Time }],
};

export const excursionDatetimeBookingPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];
