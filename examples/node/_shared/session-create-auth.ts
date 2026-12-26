/**
 * Env → тело **`createSession`** (`CreateAuthSessionReq`) для примеров Telegram deep-link.
 * Не OTP: не путать с **`buildSendCodeReqFromAuthEnv`** / **`TORROW_AUTH_ACCOUNT_TYPE`**.
 */
import {
  AccountType,
  parseAccountType,
  resolveAccountRegionStorageId,
  type CreateAuthSessionReq,
} from "@torrow/sdk-client";
import { countryFromAuthEnv, regionStorageIdFromAuthEnv } from "./session-otp-sendcode.js";

/**
 * `TORROW_AUTH_CREATE_SESSION_ACCOUNT_TYPE` для **`createSession`**.
 * Пустой env → **`Telegram`**.
 */
export function createSessionAccountTypeFromEnv(
  raw: string | undefined = process.env.TORROW_AUTH_CREATE_SESSION_ACCOUNT_TYPE,
): AccountType {
  const t = raw?.trim();
  if (!t) {
    return AccountType.Telegram;
  }
  const match = parseAccountType(t);
  if (!match) {
    console.error(
      `TORROW_AUTH_CREATE_SESSION_ACCOUNT_TYPE must be one of: ${Object.values(AccountType).join(", ")} (default ${AccountType.Telegram}). Got: "${t}".`,
    );
    process.exit(1);
  }

  return match;
}

/** Сборка тела `createSession` из стандартных env примеров (без вызова API). */
export function buildCreateAuthSessionReqFromAuthEnv(
  accountType: AccountType = createSessionAccountTypeFromEnv(),
): CreateAuthSessionReq {
  const language = process.env.TORROW_AUTH_LANGUAGE?.trim() || "ru";

  // Регион новой учётной записи: TORROW_AUTH_REGION_STORAGE_ID → TORROW_AUTH_COUNTRY → 70 (правило SDK).
  let regionStorageId: number;
  try {
    regionStorageId = resolveAccountRegionStorageId({
      regionStorageId: regionStorageIdFromAuthEnv(),
      country: countryFromAuthEnv(),
    });
  } catch {
    console.error(`TORROW_AUTH_COUNTRY: неизвестный ISO-код страны "${countryFromAuthEnv()}".`);
    process.exit(1);
  }
  const captcha = process.env.TORROW_AUTH_CAPTCHA?.trim();
  const inviteSessionId = process.env.TORROW_AUTH_INVITE_SESSION_ID?.trim();
  const deviceId = process.env.TORROW_DEVICE_ID?.trim();

  return {
    accountType,
    language,
    regionStorageId,
    ...(inviteSessionId ? { inviteSessionId } : {}),
    ...(captcha ? { captcha } : {}),
    ...(deviceId ? { deviceId } : {}),
  };
}
