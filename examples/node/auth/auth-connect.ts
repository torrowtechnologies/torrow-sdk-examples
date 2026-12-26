/**
 * **Канон:** restore сессии — **`TorrowAuth.connect`** + **`FileTokenStorage`**.
 *
 * Без OTP: печатает **`session.status`**. Если файл пустой / access мёртв без refresh —
 * будет `unauthenticated` или `expired` (далее — **`functional/login.ts`**).
 *
 * Env: опционально **`TORROW_CLIENT_ID`** / **`TORROW_CLIENT_SECRET`** (override дефолта SDK),
 * **`TORROW_TOKEN_FILE`**, **`TORROW_DEVICE_ID`**, **`TORROW_AUTH_DEVICE_TYPE`**.
 */
import { readAppCredentialsFromEnv, readTokenFilePathFromEnv } from "../_shared/session-env.js";
import { TorrowAuth, TokenSessionStatus } from "@torrow/sdk-auth";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { readDeviceInfoFromEnv } from "../_shared/device-info-from-env.js";

async function main(): Promise<void> {
  // App credentials — нужны, если в файле только refresh (проактивный refresh)
  const appCredentials = readAppCredentialsFromEnv();

  // JSON-файл токенов сессии (access / refresh / TTL / deviceId)
  const tokenStorage = new FileTokenStorage(readTokenFilePathFromEnv());

  // deviceId из файла или env + deviceType из env
  const deviceInfo = await readDeviceInfoFromEnv(tokenStorage);

  // Restore: load storage → refresh при необходимости → client с Bearer
  const { client, session } = await TorrowAuth.connect({
    userAgent: "torrow-sdk-example/auth-connect",
    appCredentials,
    tokenStorage,
    deviceInfo,
  });

  const out = session.getTokenSnapshot();
  let profileCount: number | null = null;
  if (session.status === TokenSessionStatus.Authenticated) {
    // Bearer готов — можно звать API
    const profiles = await client.user.profiles.list();
    profileCount = profiles.length;
  }

  console.log(
    JSON.stringify({
      ok: true,
      status: session.status,
      tokenFile: tokenStorage.filePath,
      profileCount,
      accessTokenPrefix: (out.accessToken ?? "").slice(0, 12) || null,
      refreshTokenPrefix: (out.refreshToken ?? "").slice(0, 12) || null,
      accessExpiresAtMs: out.accessExpiresAtMs ?? null,
      deviceIdPrefix: out.deviceId ? `${out.deviceId.slice(0, 8)}…` : null,
      note: noteForStatus(session.status),
    }),
  );
}

/** Подсказка по статусу: вход нужен только без токенов или с истёкшими; без пользователя — регистрация. */
function noteForStatus(status: TokenSessionStatus): string {
  switch (status) {
    case TokenSessionStatus.Authenticated:
      return "Bearer ready via TorrowAuth.connect";
    case TokenSessionStatus.RegistrationRequired:
      return "account has no user — run object/register-user.ts (or log out)";
    case TokenSessionStatus.Reconnecting:
      return "refresh failed temporarily — tokens kept, the next request retries refresh";
    case TokenSessionStatus.Unauthenticated:
    case TokenSessionStatus.Expired:
      return "not authenticated — run functional/login.ts or functional/login-with-link.ts";
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
