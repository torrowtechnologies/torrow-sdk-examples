import {
  BookingWizardStepKind,
  PaymentProviderType,
  ServiceType,
  UsageType,
  type PaymentProperties,
} from "@torrow/sdk-client";
import { DemoBookingTimePick, type DemoBookingPlan, type DemoServiceSpec } from "../demo-service.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS, EXAMPLE_CLIENT_FIELD_VALUES } from "../service-client-fields.js";

/** Параметры способа оплаты Tinkoff; серверный subtype (`discriminator`) SDK подставляет по провайдеру. */
interface TinkoffPaymentParametersWire {
  /** Терминал интеграции; в примере — намеренно невалидный (выдуманный): Tinkoff отвечает кодом 501 «терминал не найден». */
  terminal: string;
  /** Пароль терминала; чувствительное значение, не выводится в лог. */
  password: string;
  /** Серверное обозначение системы налогообложения. */
  taxation: string;
  /** Распределение платежа; null — без распределения. */
  split: string | null;
  /** Общий текст об оплате. */
  text: string;
  /** Сообщение до оплаты. */
  beforePayMessage: string;
  /** Сообщение после оплаты. */
  afterPayMessage: string;
}

/**
 * Платная запись: стрижка → мастер → время → оплата Tinkoff. Терминал намеренно невалидный (выдуманный): запись
 * падает с ошибкой настройки оплаты, заказ не создаётся, списания нет.
 * `password` — новый на каждый запуск (`crypto.randomUUID()` в entrypoint); spec не логируется целиком.
 */
export function createSalonPaymentTinkoffSpec(password: string): DemoServiceSpec {
  const parameters: TinkoffPaymentParametersWire = {
    terminal: "1700000000009DEMO",
    password,
    taxation: "usn_income",
    split: null,
    text: "Общая информация об оплате",
    beforePayMessage: "Номер 4300 0000 0000 0777 , срок 12/30 , код 111",
    afterPayMessage: "Это комментарий после оплаты",
  };

  // Generated PaymentProperties описывает только общий текст; поля провайдера передаются как есть.
  const paymentProperties: PaymentProperties = {
    paymentProviderType: PaymentProviderType.Tinkoff,
    parameters,
    numeratorId: null,
    waitForConfirmation: false,
  };

  return {
    id: "salon-payment-tinkoff",
    story: "Платная запись на стрижку с оплатой через Tinkoff (выдуманный терминал).",
    serviceName: "SDK платная запись в салон (Tinkoff)",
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
      { key: "tinkoff", groupKey: "payment", name: "Оплата Tinkoff", paymentProperties },
    ],
    wizardSteps: [
      { kind: BookingWizardStepKind.Resource, groupKey: "haircut" },
      { kind: BookingWizardStepKind.Resource, groupKey: "master" },
      { kind: BookingWizardStepKind.Time },
      { kind: BookingWizardStepKind.Payment },
    ],

    // Обязательные имя и email клиента: Tinkoff без контакта для чека отказывает. Контакт для чека SDK обеспечивает
    // сам, но пример задаёт поля явно, чтобы услугу можно было редактировать в приложении Torrow.
    participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
  };
}

export const salonPaymentTinkoffBookingPlan: DemoBookingPlan = [
  { kind: BookingWizardStepKind.Resource, groupKey: "haircut", resourceKey: "haircut" },
  { kind: BookingWizardStepKind.Resource, groupKey: "master", resourceKey: "anna" },
  { kind: BookingWizardStepKind.Time, pick: DemoBookingTimePick.FirstSlot },
  { kind: BookingWizardStepKind.Payment, resourceKey: "tinkoff" },
  {
    kind: BookingWizardStepKind.Consumer,
    fields: [...EXAMPLE_CLIENT_FIELD_VALUES],
  },
];
