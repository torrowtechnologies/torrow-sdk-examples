/**
 * CRUD услуги — `client.services.create` → `get` → `update` → `get` → `delete`.
 *
 * Пример создаёт свой временный элемент, проверяет каждое изменение чтением и удаляет элемент в конце.
 * Из `_shared/` взята только обвязка: вход (`openExampleAuthSession`), сравнение отправленного с прочитанным
 * (`assertExampleDraftSubtreeMatchesRead`) и короткий вывод (`summarizeExampleResult`).
 * Запуск: npx tsx --env-file=.env examples/node/item-services/services-crud.ts
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  InformationFieldRequirementType,
  InformationFieldType,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Данные для создания услуги
const createdService: ServiceItemForCreateOrUpdate = {
  name: "SDK services-crud (create)",
  description: "Hello from torrow-sdk-ts services-crud example.",

  // Что клиент обязан указать при записи: имя и email. Без имени и контакта услугу не сохранит редактор приложения.
  participateFieldRequirements: {
    participateFieldRequirementList: [
      {
        participationFieldType: InformationFieldType.FullName,
        participationFieldRequirementType: InformationFieldRequirementType.Required,
        name: "ФИО",
      },
      {
        participationFieldType: InformationFieldType.MainEmail,
        participationFieldRequirementType: InformationFieldRequirementType.Required,
        name: "Email",
      },
    ],
  },
};

// Данные для обновления услуги
const updatedService: ServiceItemForCreateOrUpdate = {
  name: "SDK services-crud (updated)",
  description: "Updated body from services-crud example.",
};

async function main(): Promise<void> {
  // Вход: вспомогательная функция примеров берёт учётную запись из .env, при первом запуске спрашивает код из письма и
  // сохраняет токены в файл, поэтому следующий запуск обходится без кода. В приложении на её месте —
  // TorrowAuth.connect и TorrowAuth.loginWithOtp (см. auth/functional/login.ts).
  // `client` готов к вызовам: access-токен SDK подставляет и обновляет сам.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/services-crud",
  });

  // Получение серверного default или первого доступного профиля для участия в элементе
  const defaultProfile = await client.user.profiles.getDefault();
  const profileId = defaultProfile?.id;
  if (!profileId) {
    throw new Error("Нет доступного профиля пользователя или у него отсутствует id. Создай профиль в приложении.");
  }

  // Создание услуги
  const created = await client.services.create(createdService, { profileId });
  const serviceId = created.id;
  if (!serviceId) {
    throw new Error("create: в ответе нет id услуги");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // Чтение услуги после создания + сверка полей с createdService
  const readAfterCreate = await client.services.get(serviceId);
  console.log("get (after create):", JSON.stringify(summarizeExampleResult(readAfterCreate)));

  // Проверяем, что элемент создан с выбранным доступным профилем.
  if (readAfterCreate.personalInfo?.profileId !== profileId) {
    throw new Error("create: профиль участия не совпадает с выбранным профилем");
  }
  assertExampleDraftSubtreeMatchesRead(createdService, readAfterCreate, { context: "services-crud/create" });

  // Обновление услуги телом updatedService
  const serviceToUpdate: ServiceItemForCreateOrUpdate = {
    ...readAfterCreate,
    ...updatedService,
  };
  const updated = await client.services.update(serviceToUpdate, {
    versionToCheck: readAfterCreate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log("update:", JSON.stringify(summarizeExampleResult(updated)));

  // Чтение услуги после обновления + сверка с updatedService
  const readAfterUpdate = await client.services.get(serviceId);
  console.log("get (after update):", JSON.stringify(summarizeExampleResult(readAfterUpdate)));
  assertExampleDraftSubtreeMatchesRead(updatedService, readAfterUpdate, { context: "services-crud/update" });

  // Удаление созданной услуги (без рекурсии и без прикреплённых вложенных элементов)
  const deletedCount = await client.services.delete(serviceId, {
    versionToCheck: readAfterUpdate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log(`delete: removed ${deletedCount} item(s)`);
  if (deletedCount !== 1) {
    throw new Error("delete: ожидалось удаление одного временного элемента");
  }
  console.log("services-crud: create → read → update → read → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
