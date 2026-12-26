/**
 * Текстовый отзыв без оценки (FeedbackType.Message) — тот же `userfeedback`, что и Score.
 *
 * Зачем: режим «комментарии» без звёзд. Владелец включает `feedbackType: FeedbackType.Message`
 * (настройки отзывов в приложении Torrow); пользователь пишет header + text через
 * `client.feedback.updateUserFeedback` **без** `score`.
 *
 * Отличие от Score (**feedback-user-score.ts**):
 * - options: `"Message"` вместо `"Score"`;
 * - в put не передаём `score` → в ответе `itemFeedback.score` обычно `null`;
 * - остальной CRUD идентичен: put / get / list / put(update) / delete.
 *
 * И создание, и правка отзыва — `updateUserFeedback`. Не путать с `createFeedback` (Discussion-only).
 *
 * Сценарий: create service → Message options → put → get → list → put → delete → cleanup.
 * OpenAPI: `/api/v1/item/{torrowId}/userfeedback`.
 *
 * Сессия: **`openExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";
import { FeedbackType, type ServiceItemForCreateOrUpdate, type UserFeedback } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK feedback-user-message",
  description: "Service for Message user-feedback example.",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

const HEADER = "SDK message feedback";
const TEXT = "Комментарий без оценки — feedback-user-message.";
const TEXT_UPDATED = "Обновлённый комментарий (Message).";

function summarizeUserFeedback(uf: UserFeedback) {
  const fb = uf.itemFeedback?.feedback;

  return {
    score: uf.itemFeedback?.score ?? null,
    messageId: fb?.messageId ? `${fb.messageId.slice(0, 8)}…` : null,
    header: fb?.header ?? null,
    text: fb?.text ?? null,
    state: fb?.state ?? null,
  };
}

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/feedback-user-message",
  });

  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let serviceId: string | undefined;
  try {
    // 1. Эфемерная услуга под отзывы.
    const service = await client.services.create(serviceDraft, { profileId });
    serviceId = service.id ?? undefined;
    if (!serviceId) {
      throw new Error("services.create: нет id");
    }
    console.log("create service:", JSON.stringify(summarizeExampleResult(service)));

    // 2. Включить текстовые отзывы (без оценки). Без этого — FEEDBACK_IS_NOT_ALLOWED.
    await client.services.updateFeedbackOptions(
      serviceId,
      { feedbackType: FeedbackType.Message },
      { versionToCheck: service.meta?.version ?? undefined, isNeedAnnouncement: false },
    );
    const withOptions = await client.services.get(serviceId);
    if (withOptions.feedbackOptions?.feedbackType !== FeedbackType.Message) {
      throw new Error(`ожидали feedbackType=Message, получили ${withOptions.feedbackOptions?.feedbackType ?? "(нет)"}`);
    }
    console.log("updateFeedbackOptions Message: OK");

    // 3. Создать отзыв: только header + text (score не передаём).
    const created = await client.feedback.updateUserFeedback(
      serviceId,
      {
        header: HEADER,
        text: TEXT,
      },
      {
        profileId,
        isNeedAnnouncement: false,
      },
    );
    console.log("updateUserFeedback (create):", JSON.stringify(summarizeUserFeedback(created)));
    const messageId = created.itemFeedback?.feedback?.messageId;
    if (!messageId) {
      throw new Error("updateUserFeedback: нет messageId");
    }
    if (created.itemFeedback?.feedback?.text !== TEXT) {
      throw new Error("updateUserFeedback: text не совпал");
    }

    // 4. Прочитать «мой» отзыв на элемент.
    const read = await client.feedback.getUserFeedback(serviceId, { throwExceptionIfNotFound: true });
    console.log("getUserFeedback:", JSON.stringify(summarizeUserFeedback(read)));

    // 5. Лента: ItemFeedback[] (у Message score обычно null, текст в feedback.text).
    const list = await client.feedback.listFeedbacks(serviceId, { take: 20, skip: 0 });
    console.log(
      "listFeedbacks:",
      JSON.stringify({
        count: list.length,
        hasMessage: list.some((row) => row.feedback?.messageId === messageId),
      }),
    );
    if (!list.some((row) => row.feedback?.messageId === messageId)) {
      throw new Error("listFeedbacks: созданный отзыв не найден");
    }

    // 6. Правка — снова put с тем же profileId (один отзыв на профиль).
    const updated = await client.feedback.updateUserFeedback(
      serviceId,
      {
        header: HEADER,
        text: TEXT_UPDATED,
      },
      {
        profileId,
        isNeedAnnouncement: false,
      },
    );
    console.log("updateUserFeedback (update):", JSON.stringify(summarizeUserFeedback(updated)));
    if (updated.itemFeedback?.feedback?.text !== TEXT_UPDATED) {
      throw new Error("updateUserFeedback update: text не обновился");
    }

    // 7. Удаление user-feedback (profileId + messageId корневого сообщения).
    const deleted = await client.feedback.deleteUserFeedback(
      serviceId,
      {
        messageId,
      },
      {
        profileId,
        isNeedAnnouncement: false,
      },
    );
    console.log(`deleteUserFeedback: removed ${deleted} item(s)`);

    console.log("feedback-user-message: options → put → get → list → put → delete — OK");
  } finally {
    if (serviceId) {
      const n = await client.services.delete(serviceId);
      console.log(`cleanup service delete: removed ${n} item(s)`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
