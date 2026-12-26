/**
 * **Канон:** Telegram deep-link — **`TorrowAuth.loginWithLink`** (`onLink` → authUrl → Start у бота).
 *
 * **Не OTP:** код не вводить — poll `requestToken` внутри SDK до ready.
 *
 * Env: опционально **`TORROW_CLIENT_ID`** / **`TORROW_CLIENT_SECRET`** (override дефолта SDK);
 * опционально **`TORROW_AUTH_CREATE_SESSION_ACCOUNT_TYPE`** (по умолчанию **Telegram**),
 * poll: **`TORROW_AUTH_TELEGRAM_POLL_INTERVAL_SECONDS`**, **`TORROW_AUTH_TELEGRAM_POLL_TIMEOUT_SECONDS`**,
 * **`TORROW_TOKEN_FILE`**, device/captcha/language — как в auth README; страна новой учётной записи —
 * **`TORROW_AUTH_COUNTRY`** (ISO-код; регион по правилу SDK, без неё — `70`).
 */
import { TorrowSdkError, TorrowSdkErrorDomain, AuthSessionErrorReason } from "@torrow/sdk-client";
import { readAppCredentialsFromEnv, readTokenFilePathFromEnv } from "../../_shared/session-env.js";
import { TorrowAuth } from "@torrow/sdk-auth";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { AccountType, resolveAccountRegionStorageId } from "@torrow/sdk-client";
import { countryFromAuthEnv, regionStorageIdFromAuthEnv } from "../../_shared/session-otp-sendcode.js";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { createSessionAccountTypeFromEnv } from "../../_shared/session-create-auth.js";

function positiveIntFromEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) {
    return fallback;
  }
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0) {
    console.error(`${name} must be a positive integer; using ${fallback}`);

    return fallback;
  }

  return n;
}

async function main(): Promise<void> {
  // App credentials обязательны для createSession / requestToken на шлюзе
  const appCredentials = readAppCredentialsFromEnv();

  // Тип аккаунта для deep-link (по умолчанию Telegram)
  const accountType = createSessionAccountTypeFromEnv();
  if (accountType !== AccountType.Telegram) {
    console.error(
      JSON.stringify({
        warn: "loginWithLink_not_otp",
        accountType,
        hint: "Phone/Email login uses TorrowAuth.loginWithOtp. loginWithLink builds authUrl (usually Telegram).",
      }),
    );
  }

  // Persist токенов после успешного poll
  const tokenStorage = new FileTokenStorage(readTokenFilePathFromEnv());
  const deviceInfo = await readDeviceInfoFromEnv(tokenStorage);
  const pollIntervalSeconds = positiveIntFromEnv("TORROW_AUTH_TELEGRAM_POLL_INTERVAL_SECONDS", 2);
  const pollTimeoutSecondsRaw = process.env.TORROW_AUTH_TELEGRAM_POLL_TIMEOUT_SECONDS?.trim();
  const pollTimeoutSeconds = pollTimeoutSecondsRaw
    ? positiveIntFromEnv("TORROW_AUTH_TELEGRAM_POLL_TIMEOUT_SECONDS", 180)
    : undefined;

  const language = process.env.TORROW_AUTH_LANGUAGE?.trim() || undefined;

  // Регион новой учётной записи фиксируется при первом входе: явный регион → страна → 70.
  const regionStorageId = regionStorageIdFromAuthEnv();
  const country = countryFromAuthEnv();
  console.log(
    JSON.stringify({
      event: "login_with_link",
      country: country ?? null,
      regionStorageId: resolveAccountRegionStorageId({ regionStorageId, country }),
    }),
  );
  const captcha = process.env.TORROW_AUTH_CAPTCHA?.trim() || undefined;
  const inviteSessionId = process.env.TORROW_AUTH_INVITE_SESSION_ID?.trim() || undefined;

  // createSession → onLink(authUrl) → poll requestToken до TokenReady → persist
  const { client, session } = await TorrowAuth.loginWithLink({
    userAgent: "torrow-sdk-example/functional/login-with-link",
    appCredentials,
    tokenStorage,
    deviceInfo,
    accountType,
    ...(language ? { language } : {}),
    ...(regionStorageId !== undefined ? { regionStorageId } : {}),
    ...(country ? { country } : {}),
    ...(captcha ? { captcha } : {}),
    ...(inviteSessionId ? { inviteSessionId } : {}),
    pollIntervalSeconds,
    ...(pollTimeoutSeconds !== undefined ? { pollTimeoutSeconds } : {}),
    onLink: (authUrl) => {
      // Показать пользователю QR / ссылку; код OTP не вводить
      console.log("");
      console.log("Open this URL in Telegram and press Start:");
      console.log(authUrl);
      console.log("");
      console.log(
        `Polling until ready (interval ${pollIntervalSeconds}s` +
          (pollTimeoutSeconds !== undefined ? `, timeout ${pollTimeoutSeconds}s` : "") +
          ")…",
      );
    },
  });

  const out = session.getTokenSnapshot();

  // Получение профиля пользователя — проверка Bearer
  const profiles = await client.user.profiles.list();
  console.log(
    JSON.stringify({
      ok: true,
      status: session.status,
      profileCount: profiles.length,
      accessTokenPrefix: (out.accessToken ?? "").slice(0, 12),
      refreshTokenPrefix: (out.refreshToken ?? "").slice(0, 12),
      accessExpiresAtMs: out.accessExpiresAtMs ?? null,
      tokenFile: tokenStorage.filePath,
      note: "tokens persisted via FileTokenStorage",
    }),
  );
}

main().catch((e: unknown) => {
  if (
    e instanceof TorrowSdkError &&
    e.detail?.domain === TorrowSdkErrorDomain.AuthSession &&
    e.detail.reason === AuthSessionErrorReason.SessionNotReady
  ) {
    console.error("Сессия ещё не готова; вход не подтверждён. Политику ожидания определяет приложение.");
  } else if (e instanceof TorrowSdkError) {
    console.error(e.toJSON());
  } else {
    console.error("Вход не завершён; исследуйте исходную ошибку отдельно без публикации секретов.");
  }
  process.exit(1);
});
