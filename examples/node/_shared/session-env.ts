/**
 * Env bootstrap сессии примеров: app credentials, путь к файлу токенов.
 */
import { DEFAULT_APP_CREDENTIALS, type AppCredentials } from "@torrow/sdk-auth";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Читает env и завершает процесс, если значение пустое после `trim()`. */
export function requireEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) {
    console.error(`Set ${name}`);
    process.exit(1);
  }

  return v;
}

/**
 * App Basic для `/api/v1/auth/*`.
 * Оба **`TORROW_CLIENT_ID`** / **`TORROW_CLIENT_SECRET`** → env;
 * иначе → {@link DEFAULT_APP_CREDENTIALS} (частичный env не смешивается с дефолтом).
 */
export function readAppCredentialsFromEnv(): AppCredentials {
  const clientId = process.env.TORROW_CLIENT_ID?.trim();
  const clientSecret = process.env.TORROW_CLIENT_SECRET?.trim();
  if (clientId && clientSecret) {
    return { clientId, clientSecret };
  }

  return DEFAULT_APP_CREDENTIALS;
}

/**
 * Путь к JSON-файлу токенов сессии.
 * **`TORROW_TOKEN_FILE`** или **`examples/.torrow-session.json`**.
 */
export function readTokenFilePathFromEnv(): string {
  const fromEnv = process.env.TORROW_TOKEN_FILE?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  const here = dirname(fileURLToPath(import.meta.url));

  return join(here, "..", "..", ".torrow-session.json");
}

/**
 * Путь к JSON-файлу токенов **peer**-сессии.
 * **`TORROW_PEER_TOKEN_FILE`** или **`examples/.torrow-peer-session.json`**.
 */
export function readPeerTokenFilePathFromEnv(): string {
  const fromEnv = process.env.TORROW_PEER_TOKEN_FILE?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  const here = dirname(fileURLToPath(import.meta.url));

  return join(here, "..", "..", ".torrow-peer-session.json");
}

/**
 * Путь к JSON-файлу токенов учётной записи примера регистрации.
 * **`TORROW_REGISTER_TOKEN_FILE`** или **`examples/.torrow-register-session.json`**: отдельный файл, чтобы не
 * затереть основную сессию примеров.
 */
export function readRegisterTokenFilePathFromEnv(): string {
  const fromEnv = process.env.TORROW_REGISTER_TOKEN_FILE?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  const here = dirname(fileURLToPath(import.meta.url));

  return join(here, "..", "..", ".torrow-register-session.json");
}
