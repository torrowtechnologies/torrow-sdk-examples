/**
 * Явный **`session.refresh()`** после **`TorrowAuth.connect`**.
 *
 * **API есть и легален**, но для приложений обычно **не нужен вручную**:
 * проактивный refresh + **`refreshOnUnauthorized`** (см. **`auth-401-refresh-retry.ts`**).
 * Этот файл — демо одноразового явного refresh (файл сессии обновится).
 *
 * Env: опционально **`TORROW_CLIENT_ID`** / **`TORROW_CLIENT_SECRET`** (override дефолта SDK);
 * **`TORROW_TOKEN_FILE`**, **`TORROW_DEVICE_ID`**, **`TORROW_AUTH_DEVICE_TYPE`**.
 */
import { readAppCredentialsFromEnv, readTokenFilePathFromEnv } from "../_shared/session-env.js";
import { TorrowAuth } from "@torrow/sdk-auth";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { readDeviceInfoFromEnv } from "../_shared/device-info-from-env.js";

async function main(): Promise<void> {
  // App credentials для /api/v1/auth/refresh
  const appCredentials = readAppCredentialsFromEnv();

  // Файл сессии с уже сохранённым refresh
  const tokenStorage = new FileTokenStorage(readTokenFilePathFromEnv());
  const tokenSnapshot = await tokenStorage.load();
  if (!tokenSnapshot.refreshToken?.trim()) {
    console.error(`Нет refreshToken в ${tokenStorage.filePath}. Сначала functional/login.ts (или email/link).`);
    process.exit(1);
  }

  const deviceInfo = await readDeviceInfoFromEnv(tokenStorage);

  // Restore сессии (может уже обновить access проактивно)
  const { session } = await TorrowAuth.connect({
    userAgent: "torrow-sdk-example/auth-refresh",
    appCredentials,
    tokenStorage,
    deviceInfo,
  });

  // Явный refresh → новая пара в FileTokenStorage. При StorageFailure память уже могла
  // измениться: effects различает Remote/SessionMemory Applied и Storage Unknown; не повторять вслепую.
  await session.refresh();

  const out = session.getTokenSnapshot();
  const expMs = out.accessExpiresAtMs ?? 0;
  console.log(
    JSON.stringify(
      {
        status: session.status,
        tokenFile: tokenStorage.filePath,
        accessTokenPrefix: (out.accessToken ?? "").slice(0, 12),
        refreshTokenPrefix: (out.refreshToken ?? "").slice(0, 12),
        expirationSecondsApprox: expMs > Date.now() ? Math.round((expMs - Date.now()) / 1000) : null,
        deviceIdPrefix: out.deviceId ? `${out.deviceId.slice(0, 8)}…` : null,
      },
      null,
      2,
    ),
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
