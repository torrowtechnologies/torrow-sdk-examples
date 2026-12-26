import { BookingWizardStepKind, PaymentProviderType, ServiceType, UsageType } from "@torrow/sdk-client";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS, EXAMPLE_CLIENT_FIELD_VALUES } from "../service-client-fields.js";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";

/** Платная запись: стрижка → мастер → время → наличные. */
export const salonPaymentSpec: DemoServiceSpec = {
  id: "salon-payment",
  story: "Платная запись на стрижку с безопасным способом оплаты наличными.",
  serviceName: "SDK платная запись в салон",
  serviceType: ServiceType.RegisterOnTime,
  defaultDuration: 600,
  servicePrice: 300,
  groups: [
    { key: "haircut", name: "Вид стрижки", usageType: UsageType.Specification },
    { key: "master", name: "Мастер", usageType: UsageType.Rent },
    { key: "payment", name: "Оплата", usageType: UsageType.Payment },
  ],
  resources: [
    { key: "haircut", groupKey: "haircut", name: "Стрижка", duration: 1800, price: 1500 },
    { key: "anna", groupKey: "master", name: "Анна", totalAmount: 1 },
    {
      key: "cash",
      groupKey: "payment",
      name: "Наличные",
      paymentProperties: { paymentProviderType: PaymentProviderType.Cash, waitForConfirmation: false },
    },
  ],
  wizardSteps: [
    { kind: BookingWizardStepKind.Resource, groupKey: "haircut" },
    { kind: BookingWizardStepKind.Resource, groupKey: "master" },
    { kind: BookingWizardStepKind.Time },
    { kind: BookingWizardStepKind.Payment },
  ],

  // Обязательные имя и email клиента: при оплате на email уходит чек. Контакт для чека мастер записи обеспечивает
  // сам, но пример задаёт поля явно, чтобы услугу можно было редактировать в приложении Torrow.
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

export const salonPaymentBookingPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "haircut", resourceKey: "haircut" },
  { kind: BookingWizardStepKind.Resource, groupKey: "master", resourceKey: "anna" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
  { kind: BookingWizardStepKind.Payment, resourceKey: "cash" },
  {
    kind: BookingWizardStepKind.Consumer,
    fields: [...EXAMPLE_CLIENT_FIELD_VALUES],
  },
];
