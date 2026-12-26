/**
 * Ответ на отзыв пользователя — ветка reply.
 *
 * Как это устроено в приложении Torrow:
 * 1. Пользователь оставляет корневой отзыв → `PUT .../userfeedback` (`updateUserFeedback`)
 *    при `feedbackType` Score или Message.
 * 2. Владелец/участник открывает отзыв и отвечает → `POST .../feedbacks/{messageId}/reply`
 *    (`replyToFeedback`). В приложении это экран обсуждения, а не отдельный `feedbackType` в форме.
 *
 * Что **не** делать для корня отзыва:
 * - `createFeedback` (`POST .../feedbacks/newmessage`) — сервер принимает только при
 *   `feedbackType: FeedbackType.Discussion`; в настройках отзывов приложения Torrow Discussion нет (None/Message/Score).
 *   Для корня см. feedback-user-*.ts.
 *
 * Типы ответов (важно):
 * - `listFeedbacks` → **`ItemFeedback[]`** (`{ score?, feedback? }` — обёртка со score);
 * - `listFeedbackReplies` → **`Feedback[]`** напрямую (без обёртки, как в OpenAPI).
 *
 * Удаление:
 * - ответ в ветке → `deleteFeedback(torrowId, replyMessageId)`;
 * - корневой user-feedback → `deleteUserFeedback` (profileId + messageId корня),
 *   не `deleteFeedback` на корне.
 *
 * Сценарий: service → Score → updateUserFeedback → reply → list/get/update reply →
 * delete reply → deleteUserFeedback → cleanup.
 *
 * OpenAPI: `/api/v1/item/{torrowId}/userfeedback`, `/api/v1/item/{torrowId}/feedbacks/...`.
 * Сессия: **`openExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";
import { FeedbackType, type Feedback, type ServiceItemForCreateOrUpdate, type UserFeedback } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK feedback-message-thread",
  description: "Service for feedback reply thread example.",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

const ROOT_HEADER = "SDK thread root";
const ROOT_TEXT = "Корневой отзыв пользователя.";
const REPLY_HEADER = "SDK thread reply";
const REPLY_TEXT = "Ответ владельца на отзыв.";
const REPLY_TEXT_UPDATED = "Ответ владельца (updated).";

/** Feedback из reply/get/update/listFeedbackReplies — плоская модель сообщения. */
function summarizeFeedback(fb: Feedback) {
  return {
    messageId: fb.messageId ? `${fb.messageId.slice(0, 8)}…` : null,
    parentId: fb.parentId ? `${fb.parentId.slice(0, 8)}…` : null,
    header: fb.header ?? null,
    text: fb.text ?? null,
    state: fb.state ?? null,
  };
}

function summarizeUserFeedback(uf: UserFeedback) {
  const fb = uf.itemFeedback?.feedback;

  return {
    score: uf.itemFeedback?.score ?? null,
    messageId: fb?.messageId ? `${fb.messageId.slice(0, 8)}…` : null,
    text: fb?.text ?? null,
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
    userAgent: "torrow-sdk-example/feedback-message-thread",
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
    // 1. Эфемерная услуга — цель ветки отзывов.
    const service = await client.services.create(serviceDraft, { profileId });
    serviceId = service.id ?? undefined;
    if (!serviceId) {
      throw new Error("services.create: нет id");
    }
    console.log("create service:", JSON.stringify(summarizeExampleResult(service)));

    // 2. Score (подойдёт и Message) — иначе userfeedback / reply не разрешены.
    await client.services.updateFeedbackOptions(
      serviceId,
      { feedbackType: FeedbackType.Score },
      { versionToCheck: service.meta?.version ?? undefined, isNeedAnnouncement: false },
    );

    // 3. Корень ветки = user feedback (как в приложении Torrow), НЕ newmessage.
    //    messageId этого сообщения — parentId для reply.
    const root = await client.feedback.updateUserFeedback(
      serviceId,
      {
        score: 4,
        header: ROOT_HEADER,
        text: ROOT_TEXT,
      },
      {
        profileId,
        isNeedAnnouncement: false,
      },
    );
    console.log("updateUserFeedback (root):", JSON.stringify(summarizeUserFeedback(root)));
    const rootId = root.itemFeedback?.feedback?.messageId;
    if (!rootId) {
      throw new Error("updateUserFeedback: нет messageId");
    }

    // 4. Ответ на отзыв (отвечает владелец или участник). parentId в ответе = rootId.
    const reply = await client.feedback.replyToFeedback(
      serviceId,
      rootId,
      {
        header: REPLY_HEADER,
        text: REPLY_TEXT,
      },
      {
        profileId,
        checkVersion: false,
        isNeedAnnouncement: false,
      },
    );
    console.log("replyToFeedback:", JSON.stringify(summarizeFeedback(reply)));
    const replyId = reply.messageId;
    if (!replyId) {
      throw new Error("replyToFeedback: нет messageId");
    }
    if (reply.parentId !== rootId) {
      throw new Error(`reply.parentId ожидался ${rootId}, получили ${reply.parentId ?? "(нет)"}`);
    }

    // 5. Список ответов: Feedback[] (не ItemFeedback[] — у listFeedbacks другая форма).
    const replies = await client.feedback.listFeedbackReplies(serviceId, rootId, { take: 20, skip: 0 });
    console.log(
      "listFeedbackReplies:",
      JSON.stringify({
        count: replies.length,
        sample: replies.slice(0, 5).map((row) => summarizeFeedback(row)),
      }),
    );
    if (!replies.some((row) => row.messageId === replyId)) {
      throw new Error("listFeedbackReplies: ответ не найден");
    }

    // 6. Чтение одного сообщения по messageId (корень или reply).
    const gotReply = await client.feedback.getFeedback(serviceId, replyId);
    console.log("getFeedback (reply):", JSON.stringify(summarizeFeedback(gotReply)));

    // 7. Правка текста ответа (updateFeedback — для сообщений ветки; корень правят updateUserFeedback).
    const updatedReply = await client.feedback.updateFeedback(
      serviceId,
      replyId,
      {
        header: REPLY_HEADER,
        text: REPLY_TEXT_UPDATED,
      },
      {
        profileId,
        isNeedAnnouncement: false,
      },
    );
    console.log("updateFeedback (reply):", JSON.stringify(summarizeFeedback(updatedReply)));
    if (updatedReply.text !== REPLY_TEXT_UPDATED) {
      throw new Error("updateFeedback: text ответа не обновился");
    }

    // 8. Сначала удаляем reply, потом корневой user-feedback.
    const deletedReply = await client.feedback.deleteFeedback(serviceId, replyId, {
      isNeedAnnouncement: false,
    });
    console.log(`deleteFeedback (reply): removed ${deletedReply} item(s)`);

    const deletedRoot = await client.feedback.deleteUserFeedback(
      serviceId,
      {
        messageId: rootId,
      },
      {
        profileId,
        isNeedAnnouncement: false,
      },
    );
    console.log(`deleteUserFeedback (root): removed ${deletedRoot} item(s)`);

    console.log("feedback-message-thread: updateUserFeedback → reply → list → get/update → delete — OK");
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
