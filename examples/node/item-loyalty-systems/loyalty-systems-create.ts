/**
 * создать программу лояльности — create → get + сверка → delete.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  LoyaltyCardUpdateNonKeyInformation,
  LoyaltyCardUpdateKeyInformation,
  LoyaltyCardIssueType,
  AnyoneAccess,
  type LoyaltySystemItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Дефолты формы создания приложения Torrow.
const draft: LoyaltySystemItemForCreateOrUpdate = {
  loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
  loyaltyCardAnyoneAccess: AnyoneAccess.Read,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyDisallowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyDisallowed,
  name: "SDK example loyalty system",
  description: "Hello from torrow-sdk-ts loyalty-systems-create example.",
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
    userAgent: "torrow-sdk-example/loyalty-systems-create",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Создание программы лояльности
  const created = await client.loyalty.systems.create(draft, { profileId });
  console.log(JSON.stringify(summarizeExampleResult(created)));

  // Чтение программы после создания + сверка полей с draft
  const read = await client.loyalty.systems.get(created.id ?? "");
  console.log(JSON.stringify(summarizeExampleResult(read)));
  assertExampleDraftSubtreeMatchesRead(draft, read, { context: "loyalty-systems-create" });
  console.log("Программа лояльности создана и прочитана успешно");

  // Удаление программы (cascade)
  const deletedCount = await client.loyalty.systems.delete(created.id ?? "", {
    cascade: true,
    withPinnedItems: false,
  });
  console.log(`cleanup delete: removed ${deletedCount} item(s)`);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
