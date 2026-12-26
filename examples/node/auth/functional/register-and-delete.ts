/**
 * Новый пользователь: регистрация и удаление **одним вызовом с колбэками**.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий есть в `raw/`, `object/`, `wizard/`.
 * 1. `account` — новый подадрес IMAP-ящика примеров;
 * 2. `registrationRequired` — `loginWithOtp` зовёт колбэк `onRegistrationRequired`: у учётной записи нет
 *    пользователя;
 * 3. `registered` — колбэк возвращает `Register` с данными; `registerUser` вызывает SDK → статус `Authenticated`,
 *    профиль есть;
 * 4. `wrongDeleteCode` — `session.deleteUser`: первый `getCode` отдаёт заведомо неверный код, SDK зовёт `getCode`
 *    снова с `lastError` (`CodeInvalid`) и остатком попыток;
 * 5. `deleted` — второй `getCode` отдаёт код из письма: пользователь и все его учётные записи удалены, сессия
 *    закрыта.
 *
 * Самодостаточный: на сервере ничего не остаётся. Env: **`TORROW_IMAP_*`** — коды на подадрес ящика.
 * Запуск: npx tsx --env-file=.env examples/node/auth/functional/register-and-delete.ts
 */
import {
  MemoryTokenStorage,
  RegistrationDecisionKind,
  TokenSessionStatus,
  TorrowAuth,
  type TokenSession,
} from "@torrow/sdk-auth";
import { OtpErrorReason } from "@torrow/sdk-client";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { readAppCredentialsFromEnv } from "../../_shared/session-env.js";
import { logSendCodeSummary } from "../../_shared/session-otp-sendcode.js";
import {
  createDeleteUserGetCode,
  createLoginGetCode,
  logDeleteCodeSent,
  requireNewTestSubaddressAccount,
  testUserRegistration,
} from "../../_shared/test-user.js";

const USER_AGENT = "torrow-sdk-example/auth/functional/register-and-delete";

/** Текущий статус сессии; через функцию, чтобы проверка выше не сужала тип для следующих шагов. */
function currentStatus(session: TokenSession): TokenSessionStatus {
  return session.status;
}

async function main(): Promise<void> {
  const account = requireNewTestSubaddressAccount();
  console.log(JSON.stringify({ step: "account", accountName: account.accountName }));

  // 1–2. Вход с регистрацией в том же вызове: решение даёт приложение, registerUser вызывает SDK.
  const { client, session } = await TorrowAuth.loginWithOtp({
    userAgent: USER_AGENT,
    appCredentials: readAppCredentialsFromEnv(),
    tokenStorage: new MemoryTokenStorage(),
    deviceInfo: await readDeviceInfoFromEnv(),
    account,
    onCodeSent: logSendCodeSummary,
    getCode: createLoginGetCode(account),
    onRegistrationRequired: () => {
      console.log(JSON.stringify({ step: "registrationRequired" }));

      return { kind: RegistrationDecisionKind.Register, input: testUserRegistration(account) };
    },
  });
  const profiles = await client.user.profiles.list();
  const statusAfterRegister = currentStatus(session);
  console.log(JSON.stringify({ step: "registered", status: statusAfterRegister, profileCount: profiles.length }));
  if (statusAfterRegister !== TokenSessionStatus.Authenticated || profiles.length === 0) {
    throw new Error("Пользователь не зарегистрирован или без профилей");
  }

  // 3–4. Удаление одним вызовом. Первый getCode — заведомо неверный код; ждать письмо начинаем уже тогда:
  // IMAP-хелпер берёт письма, пришедшие после начала ожидания.
  const fromMail = createDeleteUserGetCode();
  let realCode: Promise<string> | undefined;
  let wrongCodeSeen = false;
  const { deletedCount } = await session.deleteUser({
    onCodeSent: logDeleteCodeSent,
    getCode: async (ctx) => {
      if (!realCode) {
        realCode = fromMail({ challenge: ctx.challenge });

        return "0".repeat(ctx.challenge.codeLength);
      }
      if (ctx.lastError?.detail?.reason === OtpErrorReason.CodeInvalid) {
        wrongCodeSeen = true;
        console.log(JSON.stringify({ step: "wrongDeleteCode", attemptsLeft: ctx.attemptsLeft ?? null }));
      }

      return realCode;
    },
  });
  const statusAfterDelete = currentStatus(session);
  console.log(JSON.stringify({ step: "deleted", deletedCount, status: statusAfterDelete }));
  if (!wrongCodeSeen || deletedCount < 1 || statusAfterDelete !== TokenSessionStatus.Unauthenticated) {
    throw new Error("Неверный код не переспрошен, пользователь не удалён или сессия не закрыта");
  }

  console.log("auth/functional/register-and-delete — OK");
}

main().catch((error: unknown) => {
  console.error("auth/functional/register-and-delete — FAILED");
  console.error(error);
  process.exit(1);
});
