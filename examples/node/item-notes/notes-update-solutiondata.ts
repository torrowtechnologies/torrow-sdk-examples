/**
 * Создание заметки → обновление `solutionData` → `get` + сверка полей → удаление.
 *
 * OpenAPI: `PUT /api/v1/notes/{torrowId}/solutiondata`
 * (для `personalSolutionData` — `updatePersonalSolutionData`, тот же фасад).
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  NoteType,
  BlockObjectType,
  LayoutType,
  type NoteItemForCreateOrUpdate,
  type SolutionDataUpdate,
} from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Данные для создания заметки
const createdNote: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "Заметка для solutionData (SDK notes-update-solutiondata)",
  data: "<p>solutionData (SDK example)</p>",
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
    userAgent: "torrow-sdk-example/notes-update-solutiondata",
  });

  // Получение профиля пользователя (query `profileId` для create)
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Создание заметки; id для следующих шагов — из ответа create
  const created = await client.notes.create(createdNote, { profileId });
  const noteId = created.id;
  if (!noteId) {
    throw new Error("create: в ответе нет id заметки");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // TorrowId для survey / home (формат packTorrowId; сущности на сервере создавать не обязательно)
  const surveyId = await client.notes.generateSurveyId();
  const homeItemId = client.notes.generateId(profileId);

  // Обновление solutionData (PUT .../notes/{id}/solutiondata)
  // Все поля OpenAPI `SolutionData` (+ вложенные Metrics / ViewBlockSettings / BlockSettings / Filter / Vk / Zoom).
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
          objectType: BlockObjectType.Note, // Note
          order: 0,
          filter: { tags: ["docs", "pinned"] },
        },
        {
          name: "Услуги",
          objectType: BlockObjectType.Service, // Service
          order: 1,
          filter: { tags: ["public"] },
        },
        {
          name: "События",
          objectType: BlockObjectType.Case, // Case
          order: 2,
          filter: { tags: ["upcoming"] },
        },
        {
          name: "Календари",
          objectType: BlockObjectType.Calendar, // Calendar
          order: 3,
          filter: { tags: null },
        },
        {
          name: "Ресурсы",
          objectType: BlockObjectType.Resource, // Resource
          order: 4,
          filter: { tags: null }, // сервер пустой [] нормализует в null
        },
        {
          name: "Контакты",
          objectType: BlockObjectType.Contact, // Contact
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
  const solutionDataResp = await client.notes.updateSolutionData(noteId, solutionData);
  console.log("updateSolutionData:", JSON.stringify(summarizeExampleResult(solutionDataResp)));

  // Чтение заметки после сохранения + сверка solutionData с отправленным телом
  const readAfterUpdate = await client.notes.get(noteId);
  console.log("get (after updateSolutionData):", JSON.stringify(summarizeExampleResult(readAfterUpdate)));
  if (!readAfterUpdate.solutionData) {
    throw new Error("get: нет solutionData после updateSolutionData");
  }
  assertExampleDraftSubtreeMatchesRead(solutionData, readAfterUpdate.solutionData, {
    context: "notes-update-solutiondata",
  });

  // Удаление созданной заметки (без рекурсии и без прикреплённых вложенных элементов)
  const deletedCount = await client.notes.delete(noteId);
  console.log(`delete: removed ${deletedCount} item(s)`);
  console.log("notes-update-solutiondata: create → updateSolutionData → get/compare → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
