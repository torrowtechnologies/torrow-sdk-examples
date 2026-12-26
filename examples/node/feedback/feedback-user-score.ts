/**
 * Отзыв с оценкой (FeedbackType.Score) — как в приложении Torrow: `PUT .../item/{id}/userfeedback`.
 *
 * Зачем: пользователь оставляет оценку (звёзды) и комментарий на элемент, у которого
 * владелец включил `feedbackType: FeedbackType.Score` (см. **feedback-options.ts**).
 *
 * Слои SDK:
 * - настройки режима — доменный фасад: `client.services.updateFeedbackOptions` (или notes/…);
 * - само тело отзыва — кросс-доменный **`client.item`** (`/api/v1/item/...`), не `client.services.*`.
 *
 * И создание, и правка отзыва — `updateUserFeedback`. **Не** `POST .../feedbacks/newmessage`:
 * тот эндпоинт — для Discussion.
 *
 * Ограничения шлюза / UI:
 * - один user-feedback на пару (элемент, профиль); повторный put = правка того же отзыва;
 * - приложение Torrow показывает кнопку «оставить отзыв» только если есть `SaveFeedbackMessage`
 *   и `isUserFeedbackNotExists`;
 * - в этом примере владелец пишет отзыв на свой же элемент (достаточно для демо API;
 *   в продукте чаще пишет участник/гость с доступом).
 *
 * Сценарий: create service → Score options → put → get → list → put(update) → delete → cleanup.
 * OpenAPI: `/api/v1/item/{torrowId}/userfeedback`, `/api/v1/item/{torrowId}/feedbacks`.
 *
 * Сессия: **`openExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";
import { FeedbackType, type ServiceItemForCreateOrUpdate, type UserFeedback } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK feedback-user-score",
  description: "Service for Score user-feedback example.",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

/** Оценка (обычно 1–5 в UI); уходит query-параметром `score` у updateUserFeedback. */
const SCORE = 5;
const HEADER = "SDK score feedback";
const TEXT = "Отлично — пример feedback-user-score.";
const TEXT_UPDATED = "Обновлённый текст отзыва (score).";

/** Короткий лог UserFeedback: score отдельно, текст/state — внутри itemFeedback.feedback. */
function summarizeUserFeedback(uf: UserFeedback) {
  const fb = uf.itemFeedback?.feedback;

  return {
    score: uf.itemFeedback?.score ?? null,
    messageId: fb?.messageId ? `${fb.messageId.slice(0, 8)}…` : null,
    header: fb?.header ?? null,
    text: fb?.text ?? null,
    state: fb?.state ?? null,
    profileId: fb?.profileId ? `${fb.profileId.slice(0, 8)}…` : null,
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
    userAgent: "torrow-sdk-example/feedback-user-score",
  });

  // profileId: query к create услуги и к put/delete userfeedback (автор отзыва).
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let serviceId: string | undefined;
  try {
    // 1. Эфемерная услуга — цель для отзывов; удалим в finally.
    const service = await client.services.create(serviceDraft, { profileId });
    serviceId = service.id ?? undefined;
    if (!serviceId) {
      throw new Error("services.create: нет id");
    }
    console.log("create service:", JSON.stringify(summarizeExampleResult(service)));

    // 2. Владелец включает режим Score (как в настройках отзывов приложения).
    //    Без этого updateUserFeedback может получить FEEDBACK_IS_NOT_ALLOWED.
    await client.services.updateFeedbackOptions(
      serviceId,
      { feedbackType: FeedbackType.Score },
      { versionToCheck: service.meta?.version ?? undefined, isNeedAnnouncement: false },
    );
    const withOptions = await client.services.get(serviceId);
    if (withOptions.feedbackOptions?.feedbackType !== FeedbackType.Score) {
      throw new Error(`ожидали feedbackType=Score, получили ${withOptions.feedbackOptions?.feedbackType ?? "(нет)"}`);
    }
    console.log("updateFeedbackOptions Score: OK");

    // 3. Создать отзыв: score + header + text (query-параметры, тела HTTP нет).
    //    Ответ — UserFeedback: score в itemFeedback.score, сообщение в itemFeedback.feedback.
    const created = await client.feedback.updateUserFeedback(
      serviceId,
      {
        score: SCORE,
        header: HEADER,
        text: TEXT,
      },
      {
        profileId,
        isNeedAnnouncement: false,
      },
    );
    console.log("updateUserFeedback (create):", JSON.stringify(summarizeUserFeedback(created)));
    if (created.itemFeedback?.score !== SCORE) {
      throw new Error(`updateUserFeedback: ожидали score=${SCORE}, получили ${created.itemFeedback?.score}`);
    }

    // messageId понадобится для deleteUserFeedback.
    const messageId = created.itemFeedback?.feedback?.messageId;
    if (!messageId) {
      throw new Error("updateUserFeedback: нет messageId");
    }

    // 4. Прочитать «мой» отзыв на этот элемент (не весь список).
    //    throwExceptionIfNotFound: true — 4xx/ошибка, если отзыва нет.
    const read = await client.feedback.getUserFeedback(serviceId, { throwExceptionIfNotFound: true });
    console.log("getUserFeedback:", JSON.stringify(summarizeUserFeedback(read)));
    if (read.itemFeedback?.feedback?.messageId !== messageId) {
      throw new Error("getUserFeedback: messageId не совпал с созданным");
    }

    // 5. Лента всех отзывов элемента (ItemFeedback[]: score + вложенный Feedback).
    //    Фильтры: scoreFrom/scoreTo, take/skip, даты и т.д. — см. ItemFacade.listFeedbacks.
    const list = await client.feedback.listFeedbacks(serviceId, { take: 20, skip: 0 });
    console.log(
      "listFeedbacks:",
      JSON.stringify({
        count: list.length,
        sample: list.slice(0, 5).map((row) => ({
          score: row.score ?? null,
          messageId: row.feedback?.messageId ? `${row.feedback.messageId.slice(0, 8)}…` : null,
          text: row.feedback?.text ?? null,
        })),
      }),
    );
    if (!list.some((row) => row.feedback?.messageId === messageId)) {
      throw new Error("listFeedbacks: созданный отзыв не найден");
    }

    // 6. Правка того же отзыва — снова updateUserFeedback (не отдельный update endpoint).
    const updated = await client.feedback.updateUserFeedback(
      serviceId,
      {
        score: SCORE,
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

    // 7. Удалить user-feedback: нужны profileId + messageId корневого сообщения.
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

    // 8. Мягкая проверка: throwExceptionIfNotFound:false → пустой/без messageId, без исключения.
    const afterDelete = await client.feedback.getUserFeedback(serviceId, {
      throwExceptionIfNotFound: false,
    });
    if (afterDelete.itemFeedback?.feedback?.messageId) {
      throw new Error("после deleteUserFeedback отзыв всё ещё есть");
    }
    console.log("getUserFeedback after delete: empty — OK");

    console.log("feedback-user-score: options → put → get → list → put → delete — OK");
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
