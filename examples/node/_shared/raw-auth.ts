/**
 * Слой методов API (`examples/node/auth/raw/`): вход по коду прямыми вызовами `client.auth.*` — без форм входа SDK.
 *
 * Те же шаги, что показывает `auth/raw/login.ts`: `sendCode` → код → `requestToken`. Хелпер нужен примерам
 * регистрации и удаления, чтобы не повторять вход в каждом файле. Повторы, классификация ошибок и хранение токенов —
 * забота кода, который зовёт методы API (в формах входа SDK это делает сам).
 */
import type { AuthAccount, AuthTokens, CodeChallenge } from "@torrow/sdk-auth";
import {
  DefaultAuthScopes,
  TokenStatus,
  TorrowClient,
  resolveAccountRegionStorageId,
  type DeviceInfo,
} from "@torrow/sdk-client";
import { readAppCredentialsFromEnv } from "./session-env.js";
import { createLoginGetCode } from "./test-user.js";

/** Клиент для `/api/v1/auth/*`: Basic приложения, без Bearer пользователя. */
export function rawIdentityClient(userAgent: string): TorrowClient {
  const app = readAppCredentialsFromEnv();

  return new TorrowClient({
    userAgent,
    appCredentials: app,
  });
}

/** Клиент API пользователя: Bearer — текущий access из `tokens` (вызывающий код обновляет его сам). */
export function rawUserClient(userAgent: string, tokens: { current: AuthTokens }): TorrowClient {
  return new TorrowClient({ userAgent, getAccessToken: async () => tokens.current.accessToken });
}

/**
 * Вход по коду методами API: `sendCode` → код (IMAP-ящик примеров или stdin) → `requestToken`. Возвращает токены;
 * отказ сервера — исключение транспорта с `http.apiErrorName` (классификации SDK здесь нет).
 */
export async function rawLoginByCode(
  identity: TorrowClient,
  account: AuthAccount,
  deviceInfo: DeviceInfo,
): Promise<AuthTokens> {
  // 1. Отправить код. Регион новой учётной записи фиксируется при первом входе.
  const regionStorageId = resolveAccountRegionStorageId({
    country: account.country,
    accountType: account.accountType,
    accountName: account.accountName,
  });

  // language обязателен на сервере (без него — HTTP 500 INTERNAL); формы входа SDK подставляют "ru" сами.
  const sent = await identity.auth.sendCode({
    accountName: account.accountName,
    type: account.accountType,
    language: "ru",
    regionStorageId,
  });
  const sessionId = sent.sessionId?.trim();
  if (!sessionId) {
    throw new Error("sendCode без sessionId");
  }

  // 2. Код из письма или stdin. Продолжение собираем сами: формы входа SDK отдали бы его готовым.
  const challenge: CodeChallenge = {
    sessionId,
    accountType: account.accountType,
    accountName: account.accountName,
    ...(sent.codeLength && sent.codeLength > 0 ? { codeLength: sent.codeLength } : {}),
    expiresAtMs: Date.now() + (sent.sessionLifeTimeInSeconds ?? 180) * 1000,
  };
  const code = await createLoginGetCode(account)({ challenge });

  // 3. Обмен кода на токены. Статус проверяем сами: метод API отдаёт ответ сервера как есть.
  const resp = await identity.auth.requestToken({
    sessionId,
    code,
    scopes: [...DefaultAuthScopes],
    deviceInfo,
  });
  if (resp.status !== TokenStatus.TokenReady || !resp.accessToken) {
    throw new Error(`requestToken: токены не выданы (status ${String(resp.status)})`);
  }

  return {
    accessToken: resp.accessToken,
    ...(resp.refreshToken ? { refreshToken: resp.refreshToken } : {}),
    ...(typeof resp.expiration === "number" ? { accessExpiresAtMs: Date.now() + resp.expiration * 1000 } : {}),
  };
}

/**
 * Выйти методом API: отозвать refresh и убедиться, что сервер его больше не принимает (`refresh` отклонён).
 * Возвращает `true`, если отзыв подтверждён.
 */
export async function rawLogout(identity: TorrowClient, tokens: AuthTokens, deviceInfo: DeviceInfo): Promise<boolean> {
  if (!tokens.refreshToken) {
    return true;
  }
  await identity.auth.revoke(tokens.refreshToken);
  try {
    await identity.auth.refresh(tokens.refreshToken, { deviceInfo });

    return false;
  } catch {
    return true;
  }
}
