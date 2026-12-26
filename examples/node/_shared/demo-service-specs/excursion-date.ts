import { ServiceType, SessionPrecisionType, TimeStepUiMode, BookingWizardStepKind } from "@torrow/sdk-client";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";

/** Экскурсия с выбором только календарной даты. */
export const excursionDateSpec: DemoServiceSpec = {
  id: "excursion-date",
  story: "Запись на обзорную экскурсию с выбором только календарной даты.",
  serviceName: "SDK экскурсия на дату",
  serviceType: ServiceType.RegisterOnTime,
  sessionPrecisionType: SessionPrecisionType.Date,
  expectedTimeStepUiMode: TimeStepUiMode.SelectDateBegin,
  defaultDuration: 24 * 60 * 60,
  servicePrice: 2_500,
  groups: [],
  resources: [],
  wizardSteps: [{ kind: BookingWizardStepKind.Time }],
};

export const excursionDateBookingPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
];
