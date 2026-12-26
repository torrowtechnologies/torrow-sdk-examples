/**
 * Настройки отзывов на элементе — `updateFeedbackOptions` (`FeedbackOptions.feedbackType`).
 *
 * Что это: владелец элемента включает/выключает блок отзывов и выбирает режим.
 * В приложении Torrow — настройки отзывов на карточке элемента.
 *
 * Допустимые значения `feedbackType` в форме владельца:
 * - **`None`** — отзывы выключены (блок не показывается);
 * - **`Score`** — отзыв с оценкой (звёзды) + текст; пишется через `client.feedback.updateUserFeedback`;
 * - **`Message`** — текстовый отзыв без оценки; тот же `updateUserFeedback`, без `score`.
 *
 * **`Discussion`** — не выбор в форме владельца: UI-режим просмотра ответов на уже
 * существующий отзыв (модалька). `createFeedback` на шлюзе принимает только
 * Discussion; для продукта корень отзыва = userfeedback (см. feedback-user-*.ts).
 *
 * Где метод: на любом item-фасаде с `TorrowItemFacade`
 * (`client.services` / `notes` / `contacts` / `cases` / `calendars` / `contexts` / `resources`).
 * Само тело отзыва — кросс-доменный `client.feedback.*`, не на `services`/`notes`.
 *
 * Сценарий: услуга + заметка → Score → Message → None (сверка через `get`) → cleanup.
 * OpenAPI: `PUT /api/v1/{domain}/{torrowId}/feedbacks/options`.
 *
 * Сессия: **`openExampleAuthSession`** (`examples/node/_shared/README.md`).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";
import {
  FeedbackType,
  NoteType,
  type FeedbackOptions,
  type NoteItemForCreateOrUpdate,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

/** Черновик услуги — всё создаётся внутри примера, не из env. */
const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK feedback-options (service)",
  description: "Service for feedbackOptions example.",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

/** Черновик заметки — тот же `updateFeedbackOptions` на другом домене. */
const noteDraft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK feedback-options (note)",
  data: "<p>Note for feedbackOptions example.</p>",
};

/** Тела PUT feedbacks/options — одно поле `feedbackType`. */
const OPTIONS_SCORE: FeedbackOptions = { feedbackType: FeedbackType.Score };
const OPTIONS_MESSAGE: FeedbackOptions = { feedbackType: FeedbackType.Message };
const OPTIONS_NONE: FeedbackOptions = { feedbackType: FeedbackType.None };

function feedbackTypeOf(item: { feedbackOptions?: FeedbackOptions | null }): string | null {
  return item.feedbackOptions?.feedbackType ?? null;
}

function assertFeedbackType(
  label: string,
  item: { feedbackOptions?: FeedbackOptions | null },
  expected: NonNullable<FeedbackOptions["feedbackType"]>,
): void {
  const actual = feedbackTypeOf(item);
  if (actual !== expected) {
    throw new Error(`${label}: ожидали feedbackType=${expected}, получили ${actual ?? "(нет)"}`);
  }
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
    userAgent: "torrow-sdk-example/feedback-options",
  });

  // profileId нужен query к create (как в остальных CRUD-примерах).
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let serviceId: string | undefined;
  let noteId: string | undefined;
  try {
    // 1. Эфемерные элементы — после сценария удалим в finally.
    const service = await client.services.create(serviceDraft, { profileId });
    serviceId = service.id ?? undefined;
    if (!serviceId) {
      throw new Error("services.create: нет id");
    }
    console.log("create service:", JSON.stringify(summarizeExampleResult(service)));

    const note = await client.notes.create(noteDraft, { profileId });
    noteId = note.id ?? undefined;
    if (!noteId) {
      throw new Error("notes.create: нет id");
    }
    console.log("create note:", JSON.stringify(summarizeExampleResult(note)));

    // 2. Услуга: цикл режимов Score → Message → None.
    //    updateFeedbackOptions возвращает TorrowObject; актуальное поле читаем через get.
    //    versionToCheck — optimistic concurrency (как versionToCheck у update item).
    await client.services.updateFeedbackOptions(serviceId, OPTIONS_SCORE, {
      versionToCheck: service.meta?.version ?? undefined,
      isNeedAnnouncement: false,
    });
    const serviceScore = await client.services.get(serviceId);
    console.log(
      "services.updateFeedbackOptions Score:",
      JSON.stringify({ ...summarizeExampleResult(serviceScore), feedbackType: feedbackTypeOf(serviceScore) }),
    );
    assertFeedbackType("service Score", serviceScore, FeedbackType.Score);

    // Message: пользователи смогут оставить текстовый отзыв (см. feedback-user-message.ts).
    await client.services.updateFeedbackOptions(serviceId, OPTIONS_MESSAGE, {
      versionToCheck: serviceScore.meta?.version ?? undefined,
      isNeedAnnouncement: false,
    });
    const serviceMessage = await client.services.get(serviceId);
    console.log(
      "services.updateFeedbackOptions Message:",
      JSON.stringify({
        ...summarizeExampleResult(serviceMessage),
        feedbackType: feedbackTypeOf(serviceMessage),
      }),
    );
    assertFeedbackType("service Message", serviceMessage, FeedbackType.Message);

    // None: отзывы выключены — блок в UI скрыт, SaveFeedbackMessage обычно недоступен.
    await client.services.updateFeedbackOptions(serviceId, OPTIONS_NONE, {
      versionToCheck: serviceMessage.meta?.version ?? undefined,
      isNeedAnnouncement: false,
    });
    const serviceNone = await client.services.get(serviceId);
    console.log(
      "services.updateFeedbackOptions None:",
      JSON.stringify({ ...summarizeExampleResult(serviceNone), feedbackType: feedbackTypeOf(serviceNone) }),
    );
    assertFeedbackType("service None", serviceNone, FeedbackType.None);

    // 3. Заметка: тот же контракт на другом path (`/api/v1/notes/.../feedbacks/options`).
    await client.notes.updateFeedbackOptions(noteId, OPTIONS_SCORE, {
      versionToCheck: note.meta?.version ?? undefined,
      isNeedAnnouncement: false,
    });
    const noteScore = await client.notes.get(noteId);
    console.log(
      "notes.updateFeedbackOptions Score:",
      JSON.stringify({ ...summarizeExampleResult(noteScore), feedbackType: feedbackTypeOf(noteScore) }),
    );
    assertFeedbackType("note Score", noteScore, FeedbackType.Score);

    console.log("feedback-options: service + note — Score → Message → None — OK");
  } finally {
    // Cleanup: элементы созданы только для демо, не оставляем мусор в аккаунте.
    if (serviceId) {
      const n = await client.services.delete(serviceId);
      console.log(`cleanup service delete: removed ${n} item(s)`);
    }
    if (noteId) {
      const n = await client.notes.delete(noteId);
      console.log(`cleanup note delete: removed ${n} item(s)`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
