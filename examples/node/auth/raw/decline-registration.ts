/**
 * Отказ от регистрации с выходом **прямыми вызовами методов API**.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий есть в `object/`, `functional/`, `wizard/`.
 * 1. `account` — новый подадрес IMAP-ящика примеров;
 * 2. `registrationRequired` — вход по коду (`sendCode` → `requestToken`); в access нет `userid`;
 * 3. `declined` — приложение решает не регистрировать (свой код отказа); пользователя не создаём;
 * 4. `loggedOut` — `client.auth.revoke(refresh)`; сервер больше не принимает этот refresh;
 * 5. `cleanup` — учётная запись без пользователя осталась на сервере (её создал вход по коду). Общий хелпер входит
 *    снова, регистрирует и удаляет пользователя — учётная запись уходит вместе с ним. Это обвязка очистки, а не
 *    часть сравниваемой оболочки.
 *
 * Самодостаточный. Env: **`TORROW_IMAP_*`** — коды на подадрес ящика.
 * Запуск: npx tsx --env-file=.env examples/node/auth/raw/decline-registration.ts
 */
import { readAccessTokenIdentity, UserRegistrationStatus } from "@torrow/sdk-client";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { rawIdentityClient, rawLoginByCode, rawLogout } from "../../_shared/raw-auth.js";
import { cleanupTestAccount, requireNewTestSubaddressAccount } from "../../_shared/test-user.js";

const USER_AGENT = "torrow-sdk-example/auth/raw/decline-registration";

/** Код отказа в словаре приложения: например, пользователь не принял условия. */
const DECLINE_CODE = "terms-not-accepted";

async function main(): Promise<void> {
  const account = requireNewTestSubaddressAccount();
  const deviceInfo = await readDeviceInfoFromEnv();
  const identity = rawIdentityClient(USER_AGENT);
  console.log(JSON.stringify({ step: "account", accountName: account.accountName }));

  // 1. Вход новой учётной записью: пользователя нет.
  const tokens = await rawLoginByCode(identity, account, deviceInfo);
  const status = readAccessTokenIdentity(tokens.accessToken).registrationStatus;
  console.log(JSON.stringify({ step: "registrationRequired", registrationStatus: status }));
  if (status !== UserRegistrationStatus.NotRegistered) {
    throw new Error("Учётная запись уже с пользователем — нужен новый адрес");
  }

  // 2. Решение приложения — не регистрировать. На уровне методов API это просто отказ вызвать user.register.
  console.log(JSON.stringify({ step: "declined", declineCode: DECLINE_CODE }));

  // 3. Выход: отозвать refresh и проверить, что сервер его больше не принимает.
  const revoked = await rawLogout(identity, tokens, deviceInfo);
  console.log(JSON.stringify({ step: "loggedOut", refreshRejected: revoked }));
  if (!revoked) {
    throw new Error("Сервер принял отозванный refresh");
  }

  // 4. Очистка учётной записи без пользователя.
  const deletedCount = await cleanupTestAccount(account, USER_AGENT);
  console.log(JSON.stringify({ step: "cleanup", deletedCount }));
  if (deletedCount < 1) {
    throw new Error("Очистка не удалила пользователя");
  }

  console.log("auth/raw/decline-registration — OK");
}

main().catch((error: unknown) => {
  console.error("auth/raw/decline-registration — FAILED");
  console.error(error);
  process.exit(1);
});
