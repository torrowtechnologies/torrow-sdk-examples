/**
 * Вход существующего пользователя **прямыми вызовами методов API** — слой без форм входа SDK.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий есть в `object/`, `functional/`, `wizard/`.
 * Здесь всё, что формы входа делают сами, видно в коде примера:
 * 1. `account` — учётная запись из env;
 * 2. `loggedIn` — `client.auth.sendCode` → код → `client.auth.requestToken`; в access есть `userid`
 *    (`readAccessTokenIdentity`), `profiles.list` не пуст (клиент с Bearer собирается вручную);
 * 3. `loggedOut` — `client.auth.revoke(refresh)`; сервер больше не принимает этот refresh.
 *
 * Ничего не создаёт. Env: **`TORROW_AUTH_ACCOUNT_NAME`**, **`TORROW_AUTH_ACCOUNT_TYPE`**; код — из IMAP-ящика
 * примеров (`TORROW_IMAP_*`, если адрес — ящик примеров) или stdin.
 * Запуск: npx tsx --env-file=.env examples/node/auth/raw/login.ts
 */
import { readAccessTokenIdentity, UserRegistrationStatus } from "@torrow/sdk-client";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { rawIdentityClient, rawLoginByCode, rawLogout, rawUserClient } from "../../_shared/raw-auth.js";
import { readTorrowAuthAccountFromEnv } from "../../_shared/session-otp-sendcode.js";

const USER_AGENT = "torrow-sdk-example/auth/raw/login";

async function main(): Promise<void> {
  const account = readTorrowAuthAccountFromEnv();
  const deviceInfo = await readDeviceInfoFromEnv();
  const identity = rawIdentityClient(USER_AGENT);
  console.log(JSON.stringify({ step: "account", accountType: account.accountType, accountName: account.accountName }));

  // Вход: sendCode → код → requestToken. Токены держит сам пример.
  const tokens = { current: await rawLoginByCode(identity, account, deviceInfo) };
  const identityOfAccess = readAccessTokenIdentity(tokens.current.accessToken);
  const profiles = await rawUserClient(USER_AGENT, tokens).user.profiles.list();
  console.log(
    JSON.stringify({
      step: "loggedIn",
      registrationStatus: identityOfAccess.registrationStatus,
      profileCount: profiles.length,
    }),
  );
  if (identityOfAccess.registrationStatus !== UserRegistrationStatus.Registered || profiles.length === 0) {
    throw new Error("В access нет userid или у пользователя нет профилей");
  }

  // Выход: отозвать refresh и проверить, что сервер его больше не принимает.
  const revoked = await rawLogout(identity, tokens.current, deviceInfo);
  console.log(JSON.stringify({ step: "loggedOut", refreshRejected: revoked }));
  if (!revoked) {
    throw new Error("Сервер принял отозванный refresh");
  }

  console.log("auth/raw/login — OK");
}

main().catch((error: unknown) => {
  console.error("auth/raw/login — FAILED");
  console.error(error);
  process.exit(1);
});
