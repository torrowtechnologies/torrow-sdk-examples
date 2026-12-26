import {
  InformationFieldRequirementType,
  InformationFieldType,
  type InformationFieldValue,
  type InformationFieldRequirements,
} from "@torrow/sdk-client";

/** Подпись поля имени клиента: видна клиенту при записи; мастер записи сопоставляет поля по типу и подписи. */
export const EXAMPLE_CLIENT_NAME_FIELD_NAME = "ФИО";
/** Подпись поля email клиента. */
export const EXAMPLE_CLIENT_EMAIL_FIELD_NAME = "Email";
/** Тестовое имя клиента в заказах примеров. */
export const EXAMPLE_CLIENT_NAME = "Клиент примера SDK";
/** Тестовый email клиента (домен example.com почту не доставляет). */
export const EXAMPLE_CLIENT_EMAIL = "sdk-example@example.com";

/**
 * Обязательные сведения клиента для услуг примеров: имя и email с непустыми подписями. SDK требует обязательный
 * телефон или email только у услуги с системой лояльности, а имя не требует; примеры задают оба, чтобы
 * услугу можно было редактировать в приложении Torrow (его редактор требует имя и контакт у любой услуги).
 */
export const EXAMPLE_CLIENT_FIELD_REQUIREMENTS: InformationFieldRequirements = {
  participateFieldRequirementList: [
    {
      participationFieldType: InformationFieldType.FullName,
      participationFieldRequirementType: InformationFieldRequirementType.Required,
      name: EXAMPLE_CLIENT_NAME_FIELD_NAME,
    },
    {
      participationFieldType: InformationFieldType.MainEmail,
      participationFieldRequirementType: InformationFieldRequirementType.Required,
      name: EXAMPLE_CLIENT_EMAIL_FIELD_NAME,
    },
  ],
};

/**
 * Значения обязательных полей {@link EXAMPLE_CLIENT_FIELD_REQUIREMENTS} для заказа: сервер не создаёт заказ без
 * всех обязательных полей участника (`NOT_ALL_REQUIRED_FIELDS_PROVIDED`). Тип и подпись совпадают с требованием.
 */
export const EXAMPLE_CLIENT_FIELD_VALUES: readonly InformationFieldValue[] = [
  {
    participationFieldType: InformationFieldType.FullName,
    name: EXAMPLE_CLIENT_NAME_FIELD_NAME,
    value: EXAMPLE_CLIENT_NAME,
  },
  {
    participationFieldType: InformationFieldType.MainEmail,
    name: EXAMPLE_CLIENT_EMAIL_FIELD_NAME,
    value: EXAMPLE_CLIENT_EMAIL,
  },
];
