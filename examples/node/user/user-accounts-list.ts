/**
 * Привязанные способы входа — `client.user.accounts.list`.
 *
 * OpenAPI: `GET /api/v1/user/accounts`.
 * `Account.type`: `Phone` | `Email` | `Telegram` (это не delivery/notification ways).
 *
 * Сценарий: list → краткий sample с маскированным `name`.
 *
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { AccountType, type Account } from "@torrow/sdk-client";

/** Маска PII в логах: email / phone / telegram. */
function maskAccountName(name: string | null | undefined, type: Account["type"]): string | null {
  if (!name) {
    return null;
  }
  if (type === AccountType.Email) {
    const at = name.indexOf("@");
    if (at <= 0) {
      return `${name.slice(0, 2)}…`;
    }

    return `${name.slice(0, Math.min(2, at))}…@${name.slice(at + 1)}`;
  }
  if (type === AccountType.Phone) {
    return name.length > 4 ? `…${name.slice(-4)}` : "…";
  }

  // Telegram / прочее
  return name.length > 4 ? `${name.slice(0, 2)}…` : "…";
}

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/user-accounts-list",
  });

  // 1. Список аккаунтов (способов входа) текущего пользователя.
  const accounts = await client.user.accounts.list({ take: 50, skip: 0 });
  console.log(
    "listAccounts:",
    JSON.stringify({
      count: accounts.length,
      byType: {
        Phone: accounts.filter((a) => a.type === AccountType.Phone).length,
        Email: accounts.filter((a) => a.type === AccountType.Email).length,
        Telegram: accounts.filter((a) => a.type === AccountType.Telegram).length,
        other: accounts.filter(
          (a) => a.type !== AccountType.Phone && a.type !== AccountType.Email && a.type !== AccountType.Telegram,
        ).length,
      },
      sample: accounts.slice(0, 10).map((a) => ({
        type: a.type ?? null,
        nameMasked: maskAccountName(a.name, a.type),
        region: a.region ?? null,
        userIdPrefix: a.userId ? `${a.userId.slice(0, 8)}…` : null,
      })),
    }),
  );
  console.log("user-accounts-list: OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
