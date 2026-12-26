/**
 * Демо реактивного 401→refresh→retry (**`refreshOnUnauthorized`**, по умолчанию **true**).
 *
 * **Поведение SDK — канон** (в приложении обычно ничего не включать: флаг уже `true`).
 * Подмена access на «живой по TTL, но невалидный» JWT — **только демо**, чтобы
 * `ensureFresh` не refresh'нул до запроса, а сервер дал 401 и сработал retry.
 * Opt-out: **`refreshOnUnauthorized: false`**.
 *
 * Env: опционально **`TORROW_CLIENT_ID`** / **`TORROW_CLIENT_SECRET`** (override дефолта SDK);
 * **`TORROW_TOKEN_FILE`**, **`TORROW_DEVICE_ID`**, **`TORROW_AUTH_DEVICE_TYPE`**.
 */
import { readAppCredentialsFromEnv, readTokenFilePathFromEnv } from "../_shared/session-env.js";
import { TorrowAuth } from "@torrow/sdk-auth";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { readDeviceInfoFromEnv } from "../_shared/device-info-from-env.js";

/**
 * JWT с будущим exp и мусорной подписью — TTL «живой», сервер отклонит. Claim `userid` обязателен: без него
 * SDK считает учётную запись незарегистрированной и не делает refresh по 401 (refresh не добавит `userid`).
 */
function untrustedButUnexpiredAccessJwt(): string {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "at+jwt" }), "utf8").toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      exp: Math.floor(Date.now() / 1000) + 3600,
      aud: "user_api",
      userid: "demo-user",
      demo: "auth-401-refresh-retry",
    }),
    "utf8",
  ).toString("base64url");

  return `${header}.${payload}.invalid-sig-for-401-demo`;
}

async function main(): Promise<void> {
  // App credentials нужны для refresh после 401
  const appCredentials = readAppCredentialsFromEnv();
  const tokenStorage = new FileTokenStorage(readTokenFilePathFromEnv());
  const tokenSnapshot = await tokenStorage.load();
  if (!tokenSnapshot.refreshToken?.trim()) {
    console.error(`Нет refreshToken в ${tokenStorage.filePath}. Сначала functional/login.ts (или email/link).`);
    process.exit(1);
  }

  // Подмена access на «свежий» по TTL, но невалидный для сервера → гарантированный 401
  await tokenStorage.save({
    ...tokenSnapshot,
    accessToken: untrustedButUnexpiredAccessJwt(),
    accessExpiresAtMs: Date.now() + 3_600_000,
  });

  const deviceInfo = await readDeviceInfoFromEnv(tokenStorage);

  // refreshOnUnauthorized default true: 401 → refresh → один retry
  const { client, session } = await TorrowAuth.connect({
    userAgent: "torrow-sdk-example/auth-401-refresh-retry",
    appCredentials,
    tokenStorage,
    deviceInfo,
  });

  // Первый profiles.list получит 401, SDK обновит токены и повторит запрос
  const profiles = await client.user.profiles.list();
  const out = session.getTokenSnapshot();
  console.log(
    JSON.stringify({
      ok: true,
      status: session.status,
      tokenFile: tokenStorage.filePath,
      profileCount: profiles.length,
      accessTokenPrefix: (out.accessToken ?? "").slice(0, 12),
      refreshTokenPrefix: (out.refreshToken ?? "").slice(0, 12),
      note: "started with untrusted JWT access; succeeded after 401→refresh→retry (default on)",
    }),
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
