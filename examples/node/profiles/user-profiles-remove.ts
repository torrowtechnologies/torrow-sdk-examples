/**
 * Удалить Профиль — `client.user.profiles.delete` (`DELETE /api/v1/user/profiles/{id}`).
 *
 * Эфемерный сценарий: `add` → проверка другого выбранного default → `remove`.
 * Если другой default не доказан, временный Профиль остаётся для ручной проверки.
 * Confirm-env не нужен: снимается только связь id, созданного этим запуском.
 *
 * `remove` здесь — сценарий под тест, не cleanup: линейный `add`→`remove` намеренно,
 * без `try/finally` (в отличие от add-body / update-properties, где remove — cleanup).
 *
 * **Сессия:** см. **`examples/node/_shared/README.md`**.
 *
 * participation / `updateParticipationProfile` — см. `docs/guides/participation.md` и
 * `examples/node/participation/`; e2e здесь не дублируем.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { ProfileType, type UserProfileItemForAdd } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { removeTemporaryProfile } from "../_shared/remove-temporary-profile.js";

const createBody: UserProfileItemForAdd = {
  name: "SDK profiles example remove",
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
    userAgent: "torrow-sdk-example/user-profiles-remove",
  });

  let createdId: string | undefined;
  try {
    // Создаём Профиль этого запуска и запоминаем только подтверждённый сервером id.
    const created = await client.user.profiles.create(createBody);
    createdId = created.id ?? undefined;
    if (!createdId) {
      throw new Error("profiles.create: в ответе нет id");
    }
    console.log("add:", JSON.stringify(summarizeExampleResult(created)));

    // Helper доказывает наличие другого выбранного default и оставшегося Профиля до удаления нашей связи.
    const remaining = await removeTemporaryProfile(client, createdId);

    // Полученный список оставшихся Профилей подтверждает результат удаления.
    console.log("remove:", JSON.stringify({ remainingCount: remaining.length }));
    console.log("user-profiles-remove: OK");
  } catch (e: unknown) {
    // После отказа не повторяем запись: выводим id для ручной проверки возможного остатка.
    if (createdId) {
      console.error(`orphan profile id=${createdId} (manual profiles.delete if still present)`);
    }
    throw e;
  }
}

// Завершаем процесс с ошибкой, чтобы автоматический запуск не принял отказ за успех.
main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
