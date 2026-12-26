/**
 * создать услугу — `client.services.create` → `get` + сверка → удаление.
 * Действия заказа (уведомления) заполняются явно базовым набором `CaseActionPresets.base`: SDK сам их не подставляет.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  InformationFieldRequirementType,
  InformationFieldType,
  type InformationFieldRequirements,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { CaseActionPresets } from "@torrow/sdk-client/builders";
import { defaultCaseActionPresetTexts } from "@torrow/sdk-case-action-texts";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

/**
 * Сведения клиента при записи. Обязательные (`RequiredField`) имя и контакт требует редактор приложения Torrow;
 * SDK требует обязательный телефон или email (`Additional*` не считаются) только у услуги с системой лояльности
 * и сам их не добавляет. Подпись `name` видит клиент — она обязательна у каждого поля.
 */
const clientFieldRequirements: InformationFieldRequirements = {
  participateFieldRequirementList: [
    {
      participationFieldType: InformationFieldType.FullName,
      participationFieldRequirementType: InformationFieldRequirementType.Required,
      name: "ФИО",
    },
    {
      participationFieldType: InformationFieldType.MainPhone,
      participationFieldRequirementType: InformationFieldRequirementType.Required,
      name: "Телефон",
    },
  ],
};

// Данные для создания услуги
const draft: ServiceItemForCreateOrUpdate = {
  name: "SDK example service",
  description: "Hello from torrow-sdk-ts services-create example.",

  // Обязательные имя и телефон клиента — без них услугу не создать.
  participateFieldRequirements: clientFieldRequirements,

  // Уведомления клиенту и исполнителю о создании, отмене и изменениях заказа + напоминание за 26 ч;
  // тексты — каталог по умолчанию, ru — язык по умолчанию (сервер сейчас шлёт только его).
  caseActionList: CaseActionPresets.base({ languages: ["ru", "en"], texts: defaultCaseActionPresetTexts }),
};

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/services-create",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let createdId: string | undefined;
  try {
    // Создание услуги напрямую из ServiceItemForCreateOrUpdate, без builder.
    const created = await client.services.create(draft, { profileId });
    createdId = created.id ?? undefined;
    if (!createdId) {
      throw new Error("Созданная услуга не содержит id.");
    }
    console.log(JSON.stringify(summarizeExampleResult(created)));

    // Чтение услуги после создания + сверка полей с draft
    const read = await client.services.get(createdId);
    console.log(JSON.stringify(summarizeExampleResult(read)));
    assertExampleDraftSubtreeMatchesRead(draft, read, { context: "services-create" });

    // Список действий сохранён целиком: сервер дописывает только rid.
    const savedActions = read.caseActionList ?? [];
    if (savedActions.length !== draft.caseActionList?.length || savedActions.some((action) => !action.rid)) {
      throw new Error("services-create: caseActionList сохранён не полностью");
    }
    console.log("Услуга создана и прочитана успешно");
  } finally {
    if (createdId) {
      try {
        const deletedCount = await client.services.delete(createdId);
        console.log(`cleanup delete: removed ${deletedCount} item(s)`);
      } catch (error) {
        console.error(`cleanup service ${createdId}:`, error);
      }
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
