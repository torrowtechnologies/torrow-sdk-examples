/**
 * CRUD календаря — `client.calendars.create` → `get` → `update` → `get` → `delete`.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 * Тела create/update и `id` календаря — в коде; `id` берётся из ответа **`create`**.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import type { CalendarItemForCreateOrUpdate } from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Данные для создания календаря
const createdCalendar: CalendarItemForCreateOrUpdate = {
  name: "SDK calendars-crud (create)",
  description: "Hello from torrow-sdk-ts calendars-crud example.",
};

// Данные для обновления календаря
const updatedCalendar: CalendarItemForCreateOrUpdate = {
  name: "SDK calendars-crud (updated)",
  description: "Updated body from calendars-crud example.",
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
    userAgent: "torrow-sdk-example/calendars-crud",
  });

  // Получение серверного default или первого доступного профиля для участия в элементе
  const defaultProfile = await client.user.profiles.getDefault();
  const profileId = defaultProfile?.id;
  if (!profileId) {
    throw new Error("Нет доступного профиля пользователя или у него отсутствует id. Создай профиль в приложении.");
  }

  // Создание календаря
  const created = await client.calendars.create(createdCalendar, { profileId });
  const calendarId = created.id;
  if (!calendarId) {
    throw new Error("create: в ответе нет id календаря");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // Чтение календаря после создания + сверка полей с createdCalendar
  const readAfterCreate = await client.calendars.get(calendarId);
  console.log("get (after create):", JSON.stringify(summarizeExampleResult(readAfterCreate)));

  // Проверяем, что элемент создан с выбранным доступным профилем.
  if (readAfterCreate.personalInfo?.profileId !== profileId) {
    throw new Error("create: профиль участия не совпадает с выбранным профилем");
  }
  assertExampleDraftSubtreeMatchesRead(createdCalendar, readAfterCreate, { context: "calendars-crud/create" });

  // Обновление календаря телом updatedCalendar
  const calendarToUpdate: CalendarItemForCreateOrUpdate = {
    ...readAfterCreate,
    ...updatedCalendar,
  };
  const updated = await client.calendars.update(calendarToUpdate, {
    versionToCheck: readAfterCreate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log("update:", JSON.stringify(summarizeExampleResult(updated)));

  // Чтение календаря после обновления + сверка с updatedCalendar
  const readAfterUpdate = await client.calendars.get(calendarId);
  console.log("get (after update):", JSON.stringify(summarizeExampleResult(readAfterUpdate)));
  assertExampleDraftSubtreeMatchesRead(updatedCalendar, readAfterUpdate, { context: "calendars-crud/update" });

  // Удаление созданного календаря (без рекурсии и без прикреплённых вложенных элементов)
  const deletedCount = await client.calendars.delete(calendarId, {
    versionToCheck: readAfterUpdate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log(`delete: removed ${deletedCount} item(s)`);
  if (deletedCount !== 1) {
    throw new Error("delete: ожидалось удаление одного временного элемента");
  }
  console.log("calendars-crud: create → read → update → read → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
