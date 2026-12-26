/**
 * CRUD события — `client.cases.create` → `get` → `update` → `get` → `delete`.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 * SDK формирует `visitCard` при создании из полей Case.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import type { CaseItemForCreateOrUpdate } from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

function caseWindow(): { beginDate: Date; endDate: Date } {
  const beginDate = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const endDate = new Date(beginDate.getTime() + 60 * 60 * 1000);

  return { beginDate, endDate };
}

const { beginDate: createBegin, endDate: createEnd } = caseWindow();

// Данные для создания события
const createdCase: CaseItemForCreateOrUpdate = {
  name: "SDK cases-crud (create)",
  description: "Hello from torrow-sdk-ts cases-crud example.",
  beginDate: createBegin,
  endDate: createEnd,
};

const { beginDate: updateBegin, endDate: updateEnd } = caseWindow();
updateBegin.setHours(updateBegin.getHours() + 1);
updateEnd.setHours(updateEnd.getHours() + 1);

// Данные для обновления события
const updatedCase: CaseItemForCreateOrUpdate = {
  name: "SDK cases-crud (updated)",
  description: "Updated body from cases-crud example.",
  beginDate: updateBegin,
  endDate: updateEnd,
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
    userAgent: "torrow-sdk-example/cases-crud",
  });

  // Получение серверного default или первого доступного профиля для участия в элементе
  const defaultProfile = await client.user.profiles.getDefault();
  const profileId = defaultProfile?.id;
  if (!profileId) {
    throw new Error("Нет доступного профиля пользователя или у него отсутствует id. Создай профиль в приложении.");
  }

  // Создание события
  const created = await client.cases.create(createdCase, { profileId });
  const caseId = created.id;
  if (!caseId) {
    throw new Error("create: в ответе нет id события");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // Чтение события после создания + сверка полей с createdCase
  const readAfterCreate = await client.cases.get(caseId);
  console.log("get (after create):", JSON.stringify(summarizeExampleResult(readAfterCreate)));

  // Проверяем, что элемент создан с выбранным доступным профилем.
  if (readAfterCreate.personalInfo?.profileId !== profileId) {
    throw new Error("create: профиль участия не совпадает с выбранным профилем");
  }
  assertExampleDraftSubtreeMatchesRead(createdCase, readAfterCreate, { context: "cases-crud/create" });

  // Обновление события телом updatedCase
  const caseToUpdate: CaseItemForCreateOrUpdate = {
    ...readAfterCreate,
    ...updatedCase,
  };

  // Результат update — событие. Сбой восстановления личных напоминаний пришёл бы отказом с effects (у этого события
  // напоминаний нет, шаг не нужен).
  const updated = await client.cases.update(caseToUpdate, {
    versionToCheck: readAfterCreate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log("update:", JSON.stringify(summarizeExampleResult(updated)));

  // Чтение события после обновления + сверка с updatedCase
  const readAfterUpdate = await client.cases.get(caseId);
  console.log("get (after update):", JSON.stringify(summarizeExampleResult(readAfterUpdate)));
  assertExampleDraftSubtreeMatchesRead(updatedCase, readAfterUpdate, { context: "cases-crud/update" });

  // Удаление созданного события (без рекурсии и без прикреплённых вложенных элементов)
  const deletedCount = await client.cases.delete(caseId, {
    versionToCheck: readAfterUpdate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log(`delete: removed ${deletedCount} item(s)`);
  if (deletedCount !== 1) {
    throw new Error("delete: ожидалось удаление одного временного элемента");
  }
  console.log("cases-crud: create → read → update → read → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
