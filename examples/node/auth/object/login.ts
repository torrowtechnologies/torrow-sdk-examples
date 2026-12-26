/**
 * Вход существующего пользователя **объектами SDK по шагам**: `createLoginFlow` → `fromTokens` → сессия.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий есть в `raw/`, `functional/`, `wizard/`.
 * Для UI с экранами между шагами: продолжение (`LoginChallenge`) переживает перезагрузку — его можно сохранить в
 * JSON и вызвать `complete` на новом экземпляре flow.
 * 1. `account` — учётная запись из env;
 * 2. `loggedIn` — `start` → продолжение через JSON → код → `complete` (новый экземпляр flow) → токены →
 *    `TorrowAuth.fromTokens` → `session.status` `Authenticated`, `profiles.list` не пуст;
 * 3. `loggedOut` — `session.logout()`: статус `Unauthenticated`, хранилище пусто.
 *
 * Ничего не создаёт. Env: **`TORROW_AUTH_ACCOUNT_NAME`**, **`TORROW_AUTH_ACCOUNT_TYPE`**; код — из IMAP-ящика
 * примеров (`TORROW_IMAP_*`, если адрес — ящик примеров) или stdin. Mobile ID — `object/login-mobile-id.ts`.
 * Запуск: npx tsx --env-file=.env examples/node/auth/object/login.ts
 */
import {
  LoginFlowStatus,
  MemoryTokenStorage,
  TokenSessionStatus,
  TorrowAuth,
  type LoginChallenge,
  type TokenSession,
} from "@torrow/sdk-auth";
import { AccountType, VerificationMethod } from "@torrow/sdk-client";
import { objectLoginOptions } from "../../_shared/object-auth.js";
import { readTorrowAuthAccountFromEnv, regionStorageIdFromAuthEnv } from "../../_shared/session-otp-sendcode.js";
import { createLoginGetCode } from "../../_shared/test-user.js";

const USER_AGENT = "torrow-sdk-example/auth/object/login";

/** Текущий статус сессии; через функцию, чтобы проверка выше не сужала тип для следующих шагов. */
function currentStatus(session: TokenSession): TokenSessionStatus {
  return session.status;
}

async function main(): Promise<void> {
  const account = readTorrowAuthAccountFromEnv();
  const options = await objectLoginOptions(USER_AGENT);
  console.log(JSON.stringify({ step: "account", accountType: account.accountType, accountName: account.accountName }));

  // 1. Экран «отправить код»: start отправляет код один раз. Для телефона TelegramGateway приоритетнее Sms; Mobile ID
  // не заявлен — пример рассчитан на ввод кода.
  const started = await TorrowAuth.createLoginFlow(options).start({
    account,
    regionStorageId: regionStorageIdFromAuthEnv(),
    supportedMethods:
      account.accountType === AccountType.Phone
        ? [VerificationMethod.TelegramGateway, VerificationMethod.Sms]
        : undefined,
  });

  // 2. Продолжение переживает перезагрузку: JSON round trip, как между запросами. Целостность — забота приложения.
  const challenge = JSON.parse(JSON.stringify(started)) as LoginChallenge;
  if (challenge.status !== LoginFlowStatus.AwaitingCode) {
    throw new Error("Сервер выбрал ожидание Mobile ID — см. object/login-mobile-id.ts");
  }

  // 3. Экран «введите код»: новый экземпляр flow — достаточно продолжения и тех же опций.
  const code = await createLoginGetCode(account)({ challenge });
  const step = await TorrowAuth.createLoginFlow(options).complete({ challenge, code });
  if (step.status !== LoginFlowStatus.Completed) {
    throw new Error(`Вход не завершён: ${step.status}`);
  }

  // 4. Токены → сессия: дальше работа с элементами, refresh и 401-повтор — внутри сессии.
  const tokenStorage = new MemoryTokenStorage();
  const { client, session } = await TorrowAuth.fromTokens({
    userAgent: USER_AGENT,
    appCredentials: options.appCredentials,
    deviceInfo: options.deviceInfo,
    tokenStorage,
    tokens: step.tokens,
  });
  const profiles = await client.user.profiles.list();
  const statusAtLogin = currentStatus(session);
  console.log(JSON.stringify({ step: "loggedIn", status: statusAtLogin, profileCount: profiles.length }));
  if (statusAtLogin !== TokenSessionStatus.Authenticated || profiles.length === 0) {
    throw new Error("Сессия не Authenticated или у пользователя нет профилей");
  }

  // 5. Выход: сессия отзывает refresh и очищает хранилище.
  await session.logout();
  const stored = await tokenStorage.load();
  const storageEmpty = !stored.accessToken && !stored.refreshToken;
  const statusAfterLogout = currentStatus(session);
  console.log(JSON.stringify({ step: "loggedOut", status: statusAfterLogout, storageEmpty }));
  if (statusAfterLogout !== TokenSessionStatus.Unauthenticated || !storageEmpty) {
    throw new Error("Сессия не закрыта");
  }

  console.log("auth/object/login — OK");
}

main().catch((error: unknown) => {
  console.error("auth/object/login — FAILED");
  console.error(error);
  process.exit(1);
});
