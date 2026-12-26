/**
 * **Канон API:** вход → публичная услуга → чтение без входа (гостевой **`new TorrowClient()`**).
 *
 * Create/updatePublicity/delete услуги — **обвязка демо** (нужен живой item на шлюзе).
 * В приложении: тот же гостевой **`new TorrowClient()`** на уже публичный id.
 *
 * 1. **`openExampleAuthSession`** (connect / OTP при необходимости).
 * 2. Создать услугу и сделать её публичной (`PublicAvailable`).
 * 3. гостевой **`new TorrowClient()`** читает ту же услугу без Bearer.
 * 4. Удалить услугу под владельцем.
 *
 * Общий файл токенов примеров при «чтении без входа» не очищаем.
 */
import { PublicityType, type ServiceItemForCreateOrUpdate, TorrowClient } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { assertExampleSessionHasAccess, openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

const draft: ServiceItemForCreateOrUpdate = {
  name: "SDK example public service",
  description: "Hello from auth-anonymous-public-service example.",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

async function main(): Promise<void> {
  // Auth владельца (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент владельца: access-токен подставляется сам
  const { client: authed, session } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/auth-anonymous-public-service",
  });
  assertExampleSessionHasAccess(session);

  // Получение профиля пользователя (query profileId для create)
  const profiles = await authed.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let serviceId: string | undefined;
  try {
    // Создание услуги под владельцем (минимальное тело)
    const created = await authed.services.create(draft, { profileId });
    serviceId = created.id ?? undefined;
    if (!serviceId) {
      throw new Error("services.create: нет id");
    }
    console.log("create:", JSON.stringify(summarizeExampleResult(created)));

    // Сделать услугу публично читаемой без Bearer (PublicAvailable)
    await authed.services.updatePublicity(serviceId, PublicityType.PublicAvailable);

    // Клиент без входа (new TorrowClient()) — общий FileTokenStorage не трогаем
    const anonymous = new TorrowClient({
      userAgent: "torrow-sdk-example/auth-anonymous-public-service-anon",
    });

    // Чтение той же услуги без Authorization
    const publicRead = await anonymous.services.get(serviceId);
    console.log(
      JSON.stringify({
        phase: "anonymous-get",
        idPrefix: publicRead.id ? `${publicRead.id.slice(0, 8)}…` : null,
        name: publicRead.name ?? null,
        publicityType: publicRead.publicityType ?? null,
        note: "new TorrowClient() — no Bearer; FileTokenStorage untouched",
      }),
    );
  } finally {
    // Cleanup: удаление услуги под владельцем (без cascade / pinned)
    if (serviceId) {
      const deletedCount = await authed.services.delete(serviceId);
      console.log(`cleanup delete: removed ${deletedCount} item(s)`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
