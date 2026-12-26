/**
 * Сид токенов «от хоста»: **`TorrowAuth.fromTokens`** → **`MemoryTokenStorage`**.
 *
 * **API канон** (`fromTokens`). Источник токенов в примере — **демо**: читаем
 * **`FileTokenStorage`** примеров «как будто» хост/webview передал снимок.
 * В приложении передавай реальные токены от хоста; файл сессии примеров не копируй как паттерн.
 *
 * Env: файл с access; для refresh после TTL — дефолт SDK Basic
 * (override: **`TORROW_CLIENT_ID`** / **`TORROW_CLIENT_SECRET`**).
 */
import { readAppCredentialsFromEnv, readTokenFilePathFromEnv } from "../_shared/session-env.js";
import { MemoryTokenStorage, TorrowAuth, type AuthTokens } from "@torrow/sdk-auth";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { readDeviceInfoFromEnv } from "../_shared/device-info-from-env.js";

async function main(): Promise<void> {
  // Снимок из файла примеров = «токены от хоста»
  const fileTokenStorage = new FileTokenStorage(readTokenFilePathFromEnv());
  const deviceInfo = await readDeviceInfoFromEnv(fileTokenStorage);

  const tokenSnapshot = await fileTokenStorage.load();
  const accessToken = tokenSnapshot.accessToken?.trim() || "";
  if (!accessToken) {
    console.error(`Нет accessToken в ${fileTokenStorage.filePath}. Сначала functional/login.ts (или email/link).`);
    process.exit(1);
  }
  const refreshToken = tokenSnapshot.refreshToken?.trim() || undefined;

  // Без app refresh после TTL недоступен (сессия до истечения access)
  const appCredentials = readAppCredentialsFromEnv();

  // Виджетный сценарий: ephemeral MemoryTokenStorage (файл не перезаписываем)
  const memoryTokenStorage = new MemoryTokenStorage();

  // Положить токены в memory storage → connect-семантика (Bearer на client).
  // Opaque/integration key: опционально accessExpiresAtMs; у JWT exp всё равно гейтит freshness.
  const tokens: AuthTokens = {
    accessToken,
    ...(refreshToken ? { refreshToken } : {}),
    ...(typeof tokenSnapshot.accessExpiresAtMs === "number" &&
    Number.isFinite(tokenSnapshot.accessExpiresAtMs) &&
    tokenSnapshot.accessExpiresAtMs > 0
      ? { accessExpiresAtMs: tokenSnapshot.accessExpiresAtMs }
      : {}),
  };
  const { client, session } = await TorrowAuth.fromTokens({
    tokens,
    userAgent: "torrow-sdk-example/auth-from-tokens",
    appCredentials,
    tokenStorage: memoryTokenStorage,
    deviceInfo,
  });

  // Демо API виджета: подписка на login-state (сразу получает текущий status).
  // unsub() — снять listener (иначе утечка в долгоживущем процессе).
  const unsub = session.onStatusChange((s) => {
    console.log(JSON.stringify({ event: "onStatusChange", status: s }));
  });

  // Получение профиля пользователя — проверка Bearer
  const profiles = await client.user.profiles.list();
  const out = session.getTokenSnapshot();
  unsub(); // отписаться: пример завершается, listener больше не нужен

  console.log(
    JSON.stringify(
      {
        ok: true,
        status: session.status,
        seededFrom: fileTokenStorage.filePath,
        hasRefresh: Boolean(refreshToken),
        hasApp: Boolean(appCredentials),
        profileCount: profiles.length,
        accessTokenPrefix: (out.accessToken ?? "").slice(0, 12),
        refreshTokenPrefix: (out.refreshToken ?? "").slice(0, 12) || null,
        note: "fromTokens seeded MemoryTokenStorage; FileTokenStorage не перезаписывался",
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
