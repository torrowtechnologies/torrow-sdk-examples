/**
 * CRUD контакта — `client.contacts.create` → `get` → `update` → `get` → `delete`.
 *
 * Пример создаёт свой временный элемент, проверяет каждое изменение чтением и удаляет элемент в конце.
 * Из `_shared/` взята только обвязка: вход (`openExampleAuthSession`), сравнение отправленного с прочитанным
 * (`assertExampleDraftSubtreeMatchesRead`) и короткий вывод (`summarizeExampleResult`).
 * Тела create/update и `id` контакта — в коде; `id` берётся из ответа **`create`**.
 * Запуск: npx tsx --env-file=.env examples/node/item-contacts/contacts-crud.ts
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import type { ContactItemForCreateOrUpdate } from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Данные для создания контакта
const createdContact: ContactItemForCreateOrUpdate = {
  name: "Сидоров Иван Петрович (SDK contacts-crud (create))",
  firstName: "Иван (SDK example)",
  lastName: "Сидоров (SDK example)",
  middleName: "Петрович (SDK example)",
};

// Данные для обновления контакта
const updatedContact: ContactItemForCreateOrUpdate = {
  name: "Сидоров Иван Петрович (SDK contacts-crud (updated))",
  firstName: "Иван (обновлено примером SDK)",
  lastName: "Сидоров (обновлено примером SDK)",
  middleName: "Петрович (обновлено примером SDK)",
};

async function main(): Promise<void> {
  // Вход: вспомогательная функция примеров берёт учётную запись из .env, при первом запуске спрашивает код из письма и
  // сохраняет токены в файл, поэтому следующий запуск обходится без кода. В приложении на её месте —
  // TorrowAuth.connect и TorrowAuth.loginWithOtp (см. auth/functional/login.ts).
  // `client` готов к вызовам: access-токен SDK подставляет и обновляет сам.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/contacts-crud",
  });

  // Получение серверного default или первого доступного профиля для участия в элементе
  const defaultProfile = await client.user.profiles.getDefault();
  const profileId = defaultProfile?.id;
  if (!profileId) {
    throw new Error("Нет доступного профиля пользователя или у него отсутствует id. Создай профиль в приложении.");
  }

  // Создание контакта
  const created = await client.contacts.create(createdContact, { profileId });
  const contactId = created.id;
  if (!contactId) {
    throw new Error("create: в ответе нет id контакта");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // Чтение контакта после создания + сверка полей с createdContact
  const readAfterCreate = await client.contacts.get(contactId);
  console.log("get (after create):", JSON.stringify(summarizeExampleResult(readAfterCreate)));

  // Проверяем, что элемент создан с выбранным доступным профилем.
  if (readAfterCreate.personalInfo?.profileId !== profileId) {
    throw new Error("create: профиль участия не совпадает с выбранным профилем");
  }
  assertExampleDraftSubtreeMatchesRead(createdContact, readAfterCreate, { context: "contacts-crud/create" });

  // Обновление контакта телом updatedContact
  const contactToUpdate: ContactItemForCreateOrUpdate = {
    ...readAfterCreate,
    ...updatedContact,
  };
  const updated = await client.contacts.update(contactToUpdate, {
    versionToCheck: readAfterCreate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log("update:", JSON.stringify(summarizeExampleResult(updated)));

  // Чтение контакта после обновления + сверка с updatedContact
  const readAfterUpdate = await client.contacts.get(contactId);
  console.log("get (after update):", JSON.stringify(summarizeExampleResult(readAfterUpdate)));
  assertExampleDraftSubtreeMatchesRead(updatedContact, readAfterUpdate, { context: "contacts-crud/update" });

  // Удаление созданного контакта (без рекурсии и без прикрепленных вложенных элементов)
  const deletedCount = await client.contacts.delete(contactId, {
    versionToCheck: readAfterUpdate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log(`delete: removed ${deletedCount} item(s)`);
  if (deletedCount !== 1) {
    throw new Error("delete: ожидалось удаление одного временного элемента");
  }
  console.log("contacts-crud: create → read → update → read → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
