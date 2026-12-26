/**
 * Дефолтный Профиль учётной записи — `client.user.profiles.getDefault`
 * Серверный default, иначе первый доступный профиль или null; рядом с `client.user.profiles.list`.
 *
 * Read-only: не вызывает set/createDefaultProfile.
 *
 * **Сессия:** см. **`examples/node/_shared/README.md`**.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/user-profiles-default",
  });

  const list = await client.user.profiles.list();
  const defaultProfile = await client.user.profiles.getDefault();
  console.log(
    JSON.stringify({
      listCount: list.length,
      listIdsPrefix: list.slice(0, 5).map((p) => (p.id ? `${p.id.slice(0, 8)}…` : null)),
      defaultProfile: defaultProfile === null ? null : summarizeExampleResult(defaultProfile),
      defaultInList: list.some((p) => p.id != null && p.id === defaultProfile?.id),
    }),
  );
  console.log("user-profiles-default: OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
