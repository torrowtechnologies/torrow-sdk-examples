/**
 * Список Профилей учётной записи — `client.user.profiles.list` (`GET /api/v1/user/profiles`).
 *
 * Профиль — `ContactItem` с `profileType` (часто `MyProfile`), привязанный к учётке через User API,
 * не обычный CRUD `/api/v1/contacts`.
 *
 * **Сессия:** см. **`examples/node/_shared/README.md`**.
 *
 * participation / `updateParticipationProfile` — см. `docs/guides/participation.md` и
 * `examples/node/participation/`; e2e здесь не дублируем.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/user-profiles-list",
  });
  const list = await client.user.profiles.list();
  console.log(
    JSON.stringify({
      count: list.length,
      profiles: list.slice(0, 8).map((c) => ({
        idPrefix: c.id ? `${c.id.slice(0, 8)}…` : null,
        profileType: c.profileType ?? null,
        nameChars: c.name?.length ?? 0,
      })),
    }),
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
