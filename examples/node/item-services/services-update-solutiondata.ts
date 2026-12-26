/**
 * Создание услуги → `updateSolutionData` → `get` + сверка → удаление.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";
import {
  BlockObjectType,
  LayoutType,
  type ServiceItemForCreateOrUpdate,
  type SolutionDataUpdate,
} from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Данные для создания услуги
const createdService: ServiceItemForCreateOrUpdate = {
  name: "Услуга для solutionData (SDK services-update-solutiondata)",
  description: "solutionData (SDK example)",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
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
    userAgent: "torrow-sdk-example/services-update-solutiondata",
  });

  // Получение профиля пользователя (query `profileId` для create)
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Создание услуги; id для следующих шагов — из ответа create
  const created = await client.services.create(createdService, { profileId });
  const serviceId = created.id;
  if (!serviceId) {
    throw new Error("create: в ответе нет id услуги");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // TorrowId для survey / home
  const surveyId = await client.services.generateSurveyId();
  const homeItemId = client.notes.generateId(profileId);

  // Обновление solutionData (PUT .../services/{id}/solutiondata)
  const solutionData: SolutionDataUpdate = {
    quickFilterTags: ["vip", "follow-up", "sdk-example"],
    metrics: {
      googleAnalytics: "G-ABCDEF1234",
      yandexMetrics: "12345678",
      facebookPixel: "987654321098765",
    },
    surveyId,
    layoutType: LayoutType.SideImage,
    homeItemIds: [homeItemId],
    viewBlockSettings: {
      blockSettings: [
        { name: "Заметки", objectType: BlockObjectType.Note, order: 0, filter: { tags: ["docs", "pinned"] } },
        { name: "Услуги", objectType: BlockObjectType.Service, order: 1, filter: { tags: ["public"] } },
        { name: "События", objectType: BlockObjectType.Case, order: 2, filter: { tags: ["upcoming"] } },
        { name: "Календари", objectType: BlockObjectType.Calendar, order: 3, filter: { tags: null } },
        { name: "Ресурсы", objectType: BlockObjectType.Resource, order: 4, filter: { tags: null } },
        { name: "Контакты", objectType: BlockObjectType.Contact, order: 5, filter: { tags: ["team"] } },
      ],
    },
    vk: { joinLink: "https://vk.com/torrow_sdk_example" },
    zoom: { joinLink: "https://zoom.us/j/1234567890?pwd=example" },
  };
  const solutionDataResp = await client.services.updateSolutionData(serviceId, solutionData);
  console.log("updateSolutionData:", JSON.stringify(summarizeExampleResult(solutionDataResp)));

  // Чтение услуги после сохранения + сверка solutionData
  const readAfterUpdate = await client.services.get(serviceId);
  console.log("get (after updateSolutionData):", JSON.stringify(summarizeExampleResult(readAfterUpdate)));
  if (!readAfterUpdate.solutionData) {
    throw new Error("get: нет solutionData после updateSolutionData");
  }
  assertExampleDraftSubtreeMatchesRead(solutionData, readAfterUpdate.solutionData, {
    context: "services-update-solutiondata",
  });

  // Удаление созданной услуги
  const deletedCount = await client.services.delete(serviceId);
  console.log(`delete: removed ${deletedCount} item(s)`);
  console.log("services-update-solutiondata: create → updateSolutionData → get/compare → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
