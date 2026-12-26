/**
 * Временный тестовый пользователь для живых примеров регистрации и удаления.
 *
 * Новая учётная запись — подадрес IMAP-ящика `TORROW_IMAP_USER` (`local+sdkreg<время>@domain`): письма с кодами
 * приходят в тот же ящик, отдельный ящик и пароль не нужны. Пример сам создаёт такого пользователя и сам удаляет
 * его через `session.deleteUser` — сервер удаляет все учётные записи пользователя и его самого.
 */
import {
  MemoryTokenStorage,
  RegistrationDecisionKind,
  TorrowAuth,
  type DeleteUserChallenge,
  type GetCodeContext,
  type AuthAccount,
  type AuthResult,
} from "@torrow/sdk-auth";
import {
  AccountType,
  ApplicationUsageType,
  CommunicationType,
  OtpErrorReason,
  TorrowSdkError,
  type Account,
  type UserRegistrationInput,
} from "@torrow/sdk-client";
import { canTryImapEmailOtpForAccount, createImapObtainCodeForAccount } from "./session-otp-email.js";
import { createStdinObtainCode } from "./session-otp-interactive.js";
import { countryFromAuthEnv, sendCodeAccountTypeFromEnv } from "./session-otp-sendcode.js";
import { readDeviceInfoFromEnv } from "./device-info-from-env.js";
import { readAppCredentialsFromEnv } from "./session-env.js";

/** Метка подадресов тестовых пользователей примеров. */
export const TEST_SUBADDRESS_TAG = "sdkreg";

/** Новый подадрес IMAP-ящика; без `TORROW_IMAP_USER` — `undefined` (живой пример без IMAP невозможен). */
export function newTestSubaddressAccount(): AuthAccount | undefined {
  const imapUser = process.env.TORROW_IMAP_USER?.trim();
  if (!imapUser?.includes("@")) {
    return undefined;
  }
  const [local, domain] = imapUser.split("@");
  const country = countryFromAuthEnv();

  return {
    accountName: `${local}+${TEST_SUBADDRESS_TAG}${Date.now()}@${domain}`,
    accountType: AccountType.Email,
    ...(country ? { country } : {}),
  };
}

/** Новый подадрес или выход с подсказкой: самодостаточному примеру нужен IMAP-ящик для кодов. */
export function requireNewTestSubaddressAccount(): AuthAccount {
  const account = newTestSubaddressAccount();
  if (!account) {
    console.error("Нужны TORROW_IMAP_HOST / TORROW_IMAP_USER / TORROW_IMAP_PASSWORD: код приходит на подадрес ящика.");
    process.exit(1);
  }

  return account;
}

/** Несколько новых подадресов IMAP-ящика (разные метки времени) — для сценариев с несколькими учётными записями. */
export function requireNewTestSubaddressAccounts(count: number): AuthAccount[] {
  const first = requireNewTestSubaddressAccount();
  const match = /^(.*\+sdkreg)(\d+)(@.*)$/.exec(first.accountName)!;

  return Array.from({ length: count }, (_, index) => ({
    ...first,
    accountName: `${match[1]}${Number(match[2]) + index}${match[3]}`,
  }));
}

/**
 * Учётная запись тестового пользователя: `TORROW_REGISTER_ACCOUNT_NAME` + `TORROW_REGISTER_ACCOUNT_TYPE` (повторный
 * запуск с тем же адресом — например, чтобы убрать пользователя после прерванного прогона) или новый подадрес.
 */
export function testAccountFromEnvOrNew(): AuthAccount {
  const name = process.env.TORROW_REGISTER_ACCOUNT_NAME?.trim();
  if (!name) {
    return requireNewTestSubaddressAccount();
  }
  const country = countryFromAuthEnv();

  return {
    accountName: name,
    accountType: sendCodeAccountTypeFromEnv(process.env.TORROW_REGISTER_ACCOUNT_TYPE, "TORROW_REGISTER_ACCOUNT_TYPE"),
    ...(country ? { country } : {}),
  };
}

/** Код входа для учётной записи: из IMAP, если письмо придёт в ящик примеров, иначе из stdin. */
export function createLoginGetCode(account: AuthAccount): (ctx: GetCodeContext) => Promise<string> {
  return canTryImapEmailOtpForAccount(account)
    ? createImapObtainCodeForAccount(account)
    : createStdinObtainCode(account.accountType);
}

/** Тестовая ли учётная запись: подадрес IMAP-ящика с меткой примеров или явно заданная `TORROW_REGISTER_ACCOUNT_NAME`. */
export function isTestAccount(account: Pick<Account, "type" | "name">): boolean {
  const name = account.name?.trim().toLowerCase() ?? "";
  const explicit = process.env.TORROW_REGISTER_ACCOUNT_NAME?.trim().toLowerCase();
  if (explicit && name === explicit) {
    return true;
  }
  const [local, domain] = (process.env.TORROW_IMAP_USER?.trim().toLowerCase() ?? "").split("@");
  if (account.type !== AccountType.Email || !local || !domain) {
    return false;
  }

  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  return new RegExp(`^${escape(local)}\\+${TEST_SUBADDRESS_TAG}\\d+@${escape(domain)}$`).test(name);
}

/** Данные регистрации тестового пользователя: литералы примера, контакт — сама учётная запись. */
export function testUserRegistration(
  account: AuthAccount,
  applicationUsageType = ApplicationUsageType.PersonalByDefaultRegistration,
  name = "Пример Регистрации SDK",
): UserRegistrationInput {
  return {
    agreement: { accepted: true },
    applicationUsageType,
    profile: {
      name,
      communications: [
        {
          type: account.accountType === AccountType.Email ? CommunicationType.Email : CommunicationType.Phone,
          value: account.accountName,
        },
      ],
    },
  };
}

/** Код удаления: из IMAP, если письмо придёт в ящик примеров, иначе из stdin. */
export function createDeleteUserGetCode(): (ctx: GetCodeContext<DeleteUserChallenge>) => Promise<string> {
  return async ({ challenge, attemptsLeft, lastError }) => {
    if (lastError) {
      console.log(JSON.stringify({ step: "deleteCode", retry: true, attemptsLeft }));
    }
    const getCode = canTryImapEmailOtpForAccount(challenge)
      ? createImapObtainCodeForAccount(challenge)
      : createStdinObtainCode(challenge.accountType);

    return getCode({ challenge });
  };
}

/** Сводка «код отправлен» без секретов. */
export function logDeleteCodeSent(challenge: DeleteUserChallenge): void {
  console.log(
    JSON.stringify({
      step: "deleteCodeSent",
      accountType: challenge.accountType,
      accountName: challenge.accountName,
      codeLength: challenge.codeLength,
      attempts: challenge.attempts,
      expiresInSec: Math.round((challenge.expiresAtMs - Date.now()) / 1000),
    }),
  );
}

/**
 * Повтор после серверного лимита отправки кода (`CodeRequestLimitExceeded`): сервер не даёт новый код той же
 * учётной записи чаще раза в несколько секунд, а пример входит ею несколько раз подряд. Backoff — задача
 * приложения (в SDK retry нет); ждём `retryAfterSeconds` из ошибки, не больше двух раз.
 */
export async function withCodeRequestBackoff<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      const detail = error instanceof TorrowSdkError ? error.detail : undefined;
      const waitSec =
        detail?.reason === OtpErrorReason.CodeRequestLimitExceeded && "retryAfterSeconds" in detail
          ? detail.retryAfterSeconds
          : undefined;
      if (waitSec === undefined || attempt >= 2) {
        throw error;
      }
      console.log(JSON.stringify({ step: "codeRequestLimit", retryAfterSeconds: waitSec }));
      await new Promise((resolve) => setTimeout(resolve, (waitSec + 1) * 1000));
    }
  }
}

/** Опции входа тестовой учётной записи: хранилище в памяти, учётные данные приложения и устройство из env. */
export async function testAuthOptions(userAgent: string) {
  return {
    userAgent,
    appCredentials: readAppCredentialsFromEnv(),
    tokenStorage: new MemoryTokenStorage(),
    deviceInfo: await readDeviceInfoFromEnv(),
  };
}

/**
 * Вход тестовой учётной записью по коду (IMAP или stdin) с ожиданием лимита отправки кода. `register` — учётную
 * запись без пользователя зарегистрировать данными {@link testUserRegistration}; без него вход без регистрации.
 */
export async function loginTestAccount(
  account: AuthAccount,
  userAgent: string,
  options: { register: boolean },
): Promise<AuthResult> {
  return withCodeRequestBackoff(async () =>
    TorrowAuth.loginWithOtp({
      ...(await testAuthOptions(userAgent)),
      account,
      onCodeSent: () => undefined,
      getCode: createLoginGetCode(account),
      ...(options.register
        ? {
            onRegistrationRequired: () => ({
              kind: RegistrationDecisionKind.Register,
              input: testUserRegistration(account),
            }),
          }
        : {}),
    }),
  );
}

/**
 * Очистка после отказа от регистрации: учётная запись без пользователя остаётся на сервере, удалить её напрямую нельзя.
 * Повторный вход той же учётной записью с регистрацией и удаление пользователя убирают её вместе с ним.
 *
 * Обвязка очистки, а не часть сравниваемой оболочки: функциональная оболочка (`loginWithOtp` + `deleteUser`) с
 * ожиданием серверного лимита кода — второй код той же учётной записи сразу после первого сервер не отправит.
 * Возвращает `deletedCount`.
 */
export async function cleanupTestAccount(account: AuthAccount, userAgent: string): Promise<number> {
  const { session } = await withCodeRequestBackoff(async () =>
    TorrowAuth.loginWithOtp({
      userAgent,
      appCredentials: readAppCredentialsFromEnv(),
      tokenStorage: new MemoryTokenStorage(),
      deviceInfo: await readDeviceInfoFromEnv(),
      account,
      onCodeSent: () => undefined,
      getCode: createLoginGetCode(account),
      onRegistrationRequired: () => ({ kind: RegistrationDecisionKind.Register, input: testUserRegistration(account) }),
    }),
  );
  const { deletedCount } = await withCodeRequestBackoff(() =>
    session.deleteUser({ onCodeSent: logDeleteCodeSent, getCode: createDeleteUserGetCode() }),
  );

  return deletedCount;
}
