import {
  BookingWizardStatus,
  BookingWizardStepKind,
  InformationFieldRequirementType,
  InformationFieldType,
  type BookingAuthAccount,
  type InformationFieldValue,
  type TorrowClient,
} from "@torrow/sdk-client";
import { pickFirstSlot } from "../book-via-wizard.js";
import {
  requireExampleId,
  type CreatedDemoService,
  type DemoBookingPlan,
  type DemoServiceSpec,
} from "../demo-service.js";
import { simpleRegisterBookingPlan, simpleRegisterSpec } from "./simple-register.js";

/** Подписи полей клиента: мастер записи сопоставляет поля по типу и подписи. */
const NAME_FIELD = "ФИО";
const EMAIL_FIELD = "Email";

/** Имя клиента, которое гость вводит в мастере; им же называется профиль нового пользователя. */
export const REGISTER_ON_BOOKING_CLIENT_NAME = "Клиент на лету SDK";

/**
 * Простая услуга примеров, но email клиента — подтверждаемый (`VerifiedMainEmail`): гость без входа заказ не создаст,
 * мастер записи ответит `AuthRequired`.
 */
export const registerOnBookingSpec: DemoServiceSpec = {
  ...simpleRegisterSpec,
  id: "register-on-booking",
  story: "Временная услуга примера регистрации клиента при записи.",
  participateFieldRequirements: {
    participateFieldRequirementList: [
      {
        participationFieldType: InformationFieldType.FullName,
        participationFieldRequirementType: InformationFieldRequirementType.Required,
        name: NAME_FIELD,
      },
      {
        participationFieldType: InformationFieldType.VerifiedMainEmail,
        participationFieldRequirementType: InformationFieldRequirementType.Required,
        name: EMAIL_FIELD,
      },
    ],
  },
};

/** Поля клиента, которые вводит гость (и затем новый пользователь). */
export function registerOnBookingClientFields(email: string): InformationFieldValue[] {
  return [
    {
      participationFieldType: InformationFieldType.FullName,
      name: NAME_FIELD,
      value: REGISTER_ON_BOOKING_CLIENT_NAME,
    },
    { participationFieldType: InformationFieldType.VerifiedMainEmail, name: EMAIL_FIELD, value: email },
  ];
}

/** План записи нового пользователя: мастер, первый слот, его имя и подтверждённый email. */
export function registerOnBookingPlan(email: string): DemoBookingPlan {
  return [
    ...simpleRegisterBookingPlan,
    { kind: BookingWizardStepKind.Consumer, fields: registerOnBookingClientFields(email) },
  ];
}

/**
 * Гость (клиент без Bearer) проходит мастер записи публичной услуги: мастер → первый слот → имя и email. На
 * подтверждаемом email мастер просит вход; возвращается учётная запись шага `AuthRequired`.
 */
export async function guestUntilAuthRequired(
  guest: TorrowClient,
  created: CreatedDemoService,
  email: string,
): Promise<BookingAuthAccount> {
  const resourceGroupId = created.groupIds.get("master");
  const resource = created.resources.get("master")?.item;
  if (!resourceGroupId || !resource) {
    throw new Error("Нет группы или ресурса master.");
  }
  let { session, step } = await guest.bookings.start(
    { serviceId: created.serviceId },
    {
      choice: {
        kind: BookingWizardStepKind.Resource,
        resourceGroupId,
        resources: [{ resourceId: requireExampleId(resource, "master"), amount: 1, resource }],
      },
    },
  );
  for (let i = 0; i < 8 && step.status === BookingWizardStatus.InputRequired; i += 1) {
    if (step.kind === BookingWizardStepKind.Time) {
      const slots = await guest.bookings.listSlots(session, {
        searchPeriod: { from: created.window.scheduleBeginning, to: created.window.scheduleEnding },
        maxSlots: 20,
      });
      const timePeriod = pickFirstSlot(slots);
      if (!timePeriod) {
        throw new Error("Нет свободных слотов.");
      }
      ({ session, step } = await guest.bookings.next(session, { kind: BookingWizardStepKind.Time, timePeriod }));
    } else if (step.kind === BookingWizardStepKind.Consumer) {
      ({ session, step } = await guest.bookings.next(session, {
        kind: BookingWizardStepKind.Consumer,
        consumerInformation: { fields: registerOnBookingClientFields(email) },
      }));
    } else {
      throw new Error(`Неожиданный шаг гостя: ${step.kind}`);
    }
  }
  if (step.status !== BookingWizardStatus.AuthRequired) {
    throw new Error(`Ожидался AuthRequired, получен ${step.status}`);
  }
  console.log(JSON.stringify({ step: "guest", status: step.status, ...step.detail.account }));

  return step.detail.account;
}
