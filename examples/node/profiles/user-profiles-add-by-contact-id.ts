/**
 * Зарегистрировать существующий контакт как Профиль — `client.user.profiles.createFromContact`
 * (`PUT /api/v1/user/profiles`, тело — JSON-строка id).
 *
 * Primary create Профиля — `profiles.create`. Этот пример — вторичный путь.
 * Owner для `contacts.create`: id из `profiles.list` если есть, иначе seed `profiles.create`
 * (seed остаётся на учётке — не удаляем: может быть последним Профилем; reuse на следующих запусках).
 * Cleanup: после успешного `addByContactId` — проверка другого default и `profiles.delete`
 * только нового профиля (не `contacts.delete`); при отказе профиль остаётся для ручной проверки.
 * Если контакт создан, а регистрация как Профиль не успела — `contacts.delete` (orphan contact).
 *
 * **Сессия:** см. **`examples/node/_shared/README.md`**.
 *
 * participation / `updateParticipationProfile` — см. `docs/guides/participation.md` и
 * `examples/node/participation/`; e2e здесь не дублируем.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { ProfileType, type ContactItemForCreateOrUpdate, type UserProfileItemForAdd } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { removeTemporaryProfile } from "../_shared/remove-temporary-profile.js";

const contactDraft: ContactItemForCreateOrUpdate = {
  name: "SDK profiles example contact-for-profile",
};

const ownerBootstrapBody: UserProfileItemForAdd = {
  name: "SDK profiles example owner-for-contact",
  profileType: ProfileType.MyProfile,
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
    userAgent: "torrow-sdk-example/user-profiles-add-by-contact-id",
  });

  let createdContactId: string | undefined;
  let profileFromContactId: string | undefined;
  let scenarioOk = false;
  let cleanupErr: unknown;

  try {
    // Контакту нужен владелец: сначала ищем уже существующий Профиль учётной записи.
    const profiles = await client.user.profiles.list();
    const existingOwnerId = profiles.find((p) => p.id)?.id ?? undefined;

    // Если Профилей нет, создаём опорный. Его не удаляем: он может оказаться последним,
    // а при следующих запусках будет повторно использован как владелец контакта.
    let ownerProfileId: string;
    if (existingOwnerId) {
      ownerProfileId = existingOwnerId;
    } else {
      const boot = await client.user.profiles.create(ownerBootstrapBody);
      const bootId = boot.id ?? undefined;
      if (!bootId) {
        throw new Error("profiles.create (bootstrap): в ответе нет id");
      }
      ownerProfileId = bootId;
      console.log("bootstrap owner profile:", bootId);
    }

    // Генерируем id в пространстве владельца и создаём отдельный контакт для регистрации.
    const contactId = client.contacts.generateId(ownerProfileId);
    const contactBody: ContactItemForCreateOrUpdate = { ...contactDraft, id: contactId };
    const createdContact = await client.contacts.create(contactBody, { profileId: ownerProfileId });
    createdContactId = contactId;
    console.log("contacts.create:", JSON.stringify(summarizeExampleResult(createdContact)));

    // Регистрируем созданный контакт как Профиль и сохраняем id для точечного снятия связи.
    const asProfile = await client.user.profiles.createFromContact(contactId);
    profileFromContactId = asProfile.id ?? contactId;
    console.log("addByContactId:", JSON.stringify(summarizeExampleResult(asProfile)));

    // После подтверждённого ответа считаем демонстрацию addByContactId завершённой.
    console.log("user-profiles-add-by-contact-id: OK");
    scenarioOk = true;
  } finally {
    // При успешной регистрации снимаем только новую связь, когда доказан другой default.
    // Ошибку очистки сохраняем до выхода из finally, чтобы не скрыть исходный отказ.
    if (profileFromContactId) {
      try {
        const remaining = await removeTemporaryProfile(client, profileFromContactId);
        console.log(`cleanup profiles.delete: remaining profiles count=${remaining.length}`);
      } catch (e: unknown) {
        console.error("cleanup profiles.delete failed:", e);
        cleanupErr ??= e;
      }
    } else if (createdContactId) {
      // Если регистрация не подтвердилась, удаляем лишь созданный контакт-сироту.
      try {
        const deletedCount = await client.contacts.delete(createdContactId);
        console.log(`cleanup contacts.delete (orphan): removed ${deletedCount} item(s)`);
      } catch (e: unknown) {
        console.error("cleanup contacts.delete failed:", e);
        cleanupErr ??= e;
      }
    }
  }

  // Успешный сценарий с неудачной очисткой должен завершиться ошибкой.
  if (scenarioOk && cleanupErr !== undefined) {
    throw cleanupErr;
  }
}

// Передаём отказ вызывающему процессу через ненулевой код завершения.
main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
