/**
 * Low-level демо только **`sendCode`** (`POST /api/v1/auth/sendcode`) — без обмена на токены.
 *
 * Слой методов API: клиент для `/api/v1/auth/*` — **`new TorrowClient({ appCredentials })`** (Basic приложения,
 * без сессии пользователя). В продукте обычно **`TorrowAuth.loginWithOtp`** (`functional/login.ts`) или
 * **`TorrowAuth.createLoginFlow`** (`object/login.ts`) — там `sendCode` внутри формы входа.
 * Telegram deep-link — **`functional/login-with-link.ts`** (не этот пример).
 *
 * Env: **`TORROW_AUTH_ACCOUNT_NAME`**, **`TORROW_AUTH_ACCOUNT_TYPE`** (`Phone` \| `Email`);
 * опционально **`TORROW_CLIENT_ID`** / **`TORROW_CLIENT_SECRET`** (override дефолта SDK).
 */
import { readAppCredentialsFromEnv } from "../../_shared/session-env.js";
import { TorrowClient, TorrowSdkError, type SendCodeResp } from "@torrow/sdk-client";
import {
  buildSendCodeReqFromAuthEnv,
  printSendCodeRateLimitExceeded,
  readTorrowAuthAccountFromEnv,
} from "../../_shared/session-otp-sendcode.js";

async function main(): Promise<void> {
  const appCredentials = readAppCredentialsFromEnv();
  const account = readTorrowAuthAccountFromEnv();

  // Токены не нужны — только Basic приложения на /auth/sendcode.
  const client = new TorrowClient({
    userAgent: "torrow-sdk-example/raw/send-code",
    appCredentials,
  });

  console.log(
    JSON.stringify({
      event: "send_code",
      accountType: account.accountType,
      note: "mutation: SMS/email/Mobile ID; без requestToken",
    }),
  );

  const body = buildSendCodeReqFromAuthEnv(account.accountName, account.accountType);
  let resp: SendCodeResp;
  try {
    resp = await client.auth.sendCode(body);
  } catch (e: unknown) {
    if (e instanceof TorrowSdkError) {
      printSendCodeRateLimitExceeded(e.getSensitiveDetails().body);
    }
    throw e;
  }

  console.log(
    JSON.stringify({
      sessionIdPrefix: resp.sessionId ? `${resp.sessionId.slice(0, 8)}…` : null,
      sessionLifeTimeInSeconds: resp.sessionLifeTimeInSeconds ?? null,
      attemptCountToUseSession: resp.attemptCountToUseSession ?? null,
      nextAvailableUsageTime: resp.nextAvailableUsageTime?.toISOString?.() ?? resp.nextAvailableUsageTime ?? null,
      usedMethod: resp.usedMethod ?? null,
      availableMethods: resp.availableMethods ?? null,
      codeLength: resp.codeLength ?? null,
      pollIntervalSeconds: resp.pollIntervalSeconds ?? null,
      next: "functional/login.ts (вход одним вызовом) или object/login.ts (вход по шагам)",
    }),
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
