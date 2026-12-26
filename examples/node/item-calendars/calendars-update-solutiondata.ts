/**
 * Создание календаря → обновление `solutionData` → `get` + сверка полей → удаление.
 *
 * OpenAPI: `PUT /api/v1/calendars/{torrowId}/solutiondata`
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  BlockObjectType,
  LayoutType,
  type CalendarItemForCreateOrUpdate,
  type SolutionDataUpdate,
} from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Данные для создания календаря
const createdCalendar: CalendarItemForCreateOrUpdate = {
  name: "Календарь для solutionData (SDK calendars-update-solutiondata)",
  description: "solutionData (SDK example)",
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
    userAgent: "torrow-sdk-example/calendars-update-solutiondata",
  });

  // Получение профиля пользователя (query `profileId` для create)
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Создание календаря; id для следующих шагов — из ответа create
  const created = await client.calendars.create(createdCalendar, { profileId });
  const calendarId = created.id;
  if (!calendarId) {
    throw new Error("create: в ответе нет id календаря");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // TorrowId для survey / home
  const surveyId = await client.calendars.generateSurveyId();
  const homeItemId = client.notes.generateId(profileId);

  // Обновление solutionData (PUT .../calendars/{id}/solutiondata)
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
        {
          name: "Заметки",
          objectType: BlockObjectType.Note,
          order: 0,
          filter: { tags: ["docs", "pinned"] },
        },
        {
          name: "Услуги",
          objectType: BlockObjectType.Service,
          order: 1,
          filter: { tags: ["public"] },
        },
        {
          name: "События",
          objectType: BlockObjectType.Case,
          order: 2,
          filter: { tags: ["upcoming"] },
        },
        {
          name: "Календари",
          objectType: BlockObjectType.Calendar,
          order: 3,
          filter: { tags: null },
        },
        {
          name: "Ресурсы",
          objectType: BlockObjectType.Resource,
          order: 4,
          filter: { tags: null },
        },
        {
          name: "Контакты",
          objectType: BlockObjectType.Contact,
          order: 5,
          filter: { tags: ["team"] },
        },
      ],
    },
    vk: {
      joinLink: "https://vk.com/torrow_sdk_example",
    },
    zoom: {
      joinLink: "https://zoom.us/j/1234567890?pwd=example",
    },
  };
  const solutionDataResp = await client.calendars.updateSolutionData(calendarId, solutionData);
  console.log("updateSolutionData:", JSON.stringify(summarizeExampleResult(solutionDataResp)));

  // Чтение календаря после сохранения + сверка solutionData
  const readAfterUpdate = await client.calendars.get(calendarId);
  console.log("get (after updateSolutionData):", JSON.stringify(summarizeExampleResult(readAfterUpdate)));
  if (!readAfterUpdate.solutionData) {
    throw new Error("get: нет solutionData после updateSolutionData");
  }
  assertExampleDraftSubtreeMatchesRead(solutionData, readAfterUpdate.solutionData, {
    context: "calendars-update-solutiondata",
  });

  // Удаление созданного календаря
  const deletedCount = await client.calendars.delete(calendarId);
  console.log(`delete: removed ${deletedCount} item(s)`);
  console.log("calendars-update-solutiondata: create → updateSolutionData → get/compare → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
