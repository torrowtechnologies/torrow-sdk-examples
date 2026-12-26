/**
 * Пошаговый слой (`examples/node/auth/object/`): вход по коду объектами SDK — `createLoginFlow` (`start` →
 * `complete`) → `TorrowAuth.fromTokens`.
 *
 * Те же шаги, что показывает `auth/object/login.ts`. Хелпер нужен примерам регистрации и удаления, чтобы не повторять
 * вход в каждом файле. Mobile ID здесь не запрашивается: ожидание подтверждения показывает `object/login-mobile-id.ts`.
 */
import {
  LoginFlowStatus,
  MemoryTokenStorage,
  TorrowAuth,
  type AuthAccount,
  type AuthResult,
  type LoginChallenge,
  type LoginFlowOptions,
} from "@torrow/sdk-auth";
import { readDeviceInfoFromEnv } from "./device-info-from-env.js";
import { readAppCredentialsFromEnv } from "./session-env.js";
import { createLoginGetCode } from "./test-user.js";

/** Опции пошагового входа примеров: полные токены в JSON (Node без cookies). */
export async function objectLoginOptions(userAgent: string): Promise<LoginFlowOptions> {
  return {
    userAgent,
    appCredentials: readAppCredentialsFromEnv(),
    deviceInfo: await readDeviceInfoFromEnv(),
    splitTokens: false,
  };
}

/**
 * Вход по коду объектами SDK: `start` → продолжение через JSON (как между запросами) → код → `complete` на новом
 * экземпляре flow → сессия из токенов (`fromTokens`, хранилище в памяти).
 */
export async function objectLoginByCode(account: AuthAccount, userAgent: string): Promise<AuthResult> {
  const options = await objectLoginOptions(userAgent);
  const started = await TorrowAuth.createLoginFlow(options).start({ account });
  const challenge = JSON.parse(JSON.stringify(started)) as LoginChallenge;
  if (challenge.status !== LoginFlowStatus.AwaitingCode) {
    throw new Error("Сервер выбрал ожидание Mobile ID — пример рассчитан на ввод кода");
  }
  const code = await createLoginGetCode(account)({ challenge });
  const step = await TorrowAuth.createLoginFlow(options).complete({ challenge, code });
  if (step.status !== LoginFlowStatus.Completed) {
    throw new Error(`Вход не завершён: ${step.status}`);
  }

  return TorrowAuth.fromTokens({
    userAgent,
    appCredentials: options.appCredentials,
    deviceInfo: options.deviceInfo,
    tokenStorage: new MemoryTokenStorage(),
    tokens: step.tokens,
  });
}
