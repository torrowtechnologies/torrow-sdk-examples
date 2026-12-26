/**
 * CRUD программы лояльности — create (обязательные поля карт) → read → update → delete.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  LoyaltyCardUpdateNonKeyInformation,
  LoyaltyCardUpdateKeyInformation,
  AnyoneAccess,
  LoyaltyCardIssueType,
  type LoyaltySystemItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Политика карт + данные для создания программы лояльности
const loyaltyCardPolicy = {
  loyaltyCardIssueType: LoyaltyCardIssueType.Manual,
  loyaltyCardAnyoneAccess: AnyoneAccess.None,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyDisallowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyDisallowed,
};

// Данные для создания программы лояльности
const createdSystem: LoyaltySystemItemForCreateOrUpdate = {
  ...loyaltyCardPolicy,
  name: "SDK loyalty-systems-crud (create)",
  description: "Hello from torrow-sdk-ts loyalty-systems-crud example.",
};

// Данные для обновления программы лояльности
const updatedSystem: LoyaltySystemItemForCreateOrUpdate = {
  ...loyaltyCardPolicy,
  name: "SDK loyalty-systems-crud (updated)",
  description: "Updated body from loyalty-systems-crud example.",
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
    userAgent: "torrow-sdk-example/loyalty-systems-crud",
  });

  // Получение серверного default или первого доступного профиля для участия в элементе
  const defaultProfile = await client.user.profiles.getDefault();
  const profileId = defaultProfile?.id;
  if (!profileId) {
    throw new Error("Нет доступного профиля пользователя или у него отсутствует id. Создай профиль в приложении.");
  }

  // Создание программы лояльности
  const created = await client.loyalty.systems.create(createdSystem, { profileId });
  const systemId = created.id;
  if (!systemId) {
    throw new Error("create: в ответе нет id программы");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // Чтение программы после создания + сверка полей с createdSystem
  const readAfterCreate = await client.loyalty.systems.get(systemId);
  console.log("get (after create):", JSON.stringify(summarizeExampleResult(readAfterCreate)));

  // Проверяем, что элемент создан с выбранным доступным профилем.
  if (readAfterCreate.personalInfo?.profileId !== profileId) {
    throw new Error("create: профиль участия не совпадает с выбранным профилем");
  }
  assertExampleDraftSubtreeMatchesRead(createdSystem, readAfterCreate, { context: "loyalty-systems-crud/create" });

  // Обновление программы телом updatedSystem
  const systemToUpdate: LoyaltySystemItemForCreateOrUpdate = {
    ...readAfterCreate,
    ...updatedSystem,
  };
  const updated = await client.loyalty.systems.update(systemToUpdate, {
    versionToCheck: readAfterCreate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log("update:", JSON.stringify(summarizeExampleResult(updated)));

  // Чтение программы после обновления + сверка с updatedSystem
  const readAfterUpdate = await client.loyalty.systems.get(systemId);
  console.log("get (after update):", JSON.stringify(summarizeExampleResult(readAfterUpdate)));
  assertExampleDraftSubtreeMatchesRead(updatedSystem, readAfterUpdate, { context: "loyalty-systems-crud/update" });

  // Удаление программы (cascade: true — карты программы)
  const deletedCount = await client.loyalty.systems.delete(systemId, {
    cascade: true,
    withPinnedItems: false,
    versionToCheck: readAfterUpdate.meta?.version ?? undefined,
    isNeedAnnouncement: false,
  });
  console.log(`delete: removed ${deletedCount} item(s)`);
  if (deletedCount !== 1) {
    throw new Error("delete: ожидалось удаление одного временного элемента");
  }
  console.log("loyalty-systems-crud: create → read → update → read → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
