/**
 * **Канон:** выход — **`session.logout()`** (revoke refresh + clear **`FileTokenStorage`**).
 *
 * Нужен живой access в файле (иначе **`connect`** сделает refresh до logout).
 *
 * Env: опционально **`TORROW_CLIENT_ID`** / **`TORROW_CLIENT_SECRET`** (override дефолта SDK);
 * **`TORROW_TOKEN_FILE`**.
 */
import { readAppCredentialsFromEnv, readTokenFilePathFromEnv } from "../_shared/session-env.js";
import { TorrowAuth } from "@torrow/sdk-auth";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { readDeviceInfoFromEnv } from "../_shared/device-info-from-env.js";

const ACCESS_SKEW_MS = 30_000;

// App credentials для revoke на шлюзе
const appCredentials = readAppCredentialsFromEnv();

async function main(): Promise<void> {
  // Файл сессии, который очистим после logout
  const tokenStorage = new FileTokenStorage(readTokenFilePathFromEnv());
  const tokenSnapshot = await tokenStorage.load();
  if (!tokenSnapshot.refreshToken?.trim()) {
    console.error(`Нет refreshToken в ${tokenStorage.filePath}. Сначала functional/login.ts (или email/link).`);
    process.exit(1);
  }
  const access = tokenSnapshot.accessToken?.trim() ?? "";
  const expires = tokenSnapshot.accessExpiresAtMs ?? 0;
  if (!access || expires <= Date.now() + ACCESS_SKEW_MS) {
    console.error(
      [
        "Нельзя выполнить logout без живого access в файле сессии:",
        "TorrowAuth.connect иначе вызовет refresh до session.logout().",
        "Обнови пару (auth-refresh) и сразу запусти этот пример,",
        `пока accessExpiresAtMs > now + ${ACCESS_SKEW_MS}ms. Файл: ${tokenStorage.filePath}`,
      ].join("\n"),
    );
    process.exit(1);
  }

  const deviceInfo = await readDeviceInfoFromEnv(tokenStorage);

  // Restore сессии перед logout
  const { session } = await TorrowAuth.connect({
    userAgent: "torrow-sdk-example/auth-logout",
    appCredentials,
    tokenStorage,
    deviceInfo,
  });

  // Следим за сменой статуса (ожидаем unauthenticated после logout)
  const unsub = session.onStatusChange((s) => {
    console.log(JSON.stringify({ event: "onStatusChange", status: s }));
  });

  // Revoke refresh на сервере + очистка local storage
  await session.logout();
  unsub();

  console.log(
    JSON.stringify(
      {
        ok: true,
        status: session.status,
        tokenFile: tokenStorage.filePath,
        note: "refresh invalidated on server; local tokens cleared in file",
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
