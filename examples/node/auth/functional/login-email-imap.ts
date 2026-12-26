import { TorrowSdkError, TorrowSdkErrorDomain, OtpErrorReason } from "@torrow/sdk-client";
/**
 * Email OTP: **`TorrowAuth.loginWithOtp`** + IMAP **`getCode`**.
 *
 * **API канон** (`loginWithOtp`). **IMAP — демо Node-автоматизации** (`createImapObtainCodeFromEnv`):
 * не тащи в UI-приложение; там свой `getCode` (форма / deep-link почты).
 * Канон OTP со stdin: **`functional/login.ts`**.
 *
 * Env: **`TORROW_AUTH_ACCOUNT_NAME`**, **`TORROW_AUTH_ACCOUNT_TYPE=Email`**
 * (имя ≡ **`TORROW_IMAP_USER`**), **`TORROW_IMAP_HOST`** / **`USER`** / **`PASSWORD`**.
 * Опционально **`TORROW_CLIENT_ID`** / **`TORROW_CLIENT_SECRET`** (override дефолта SDK).
 * IMAP-тройка и совпадение имён — внутри **`createImapObtainCodeFromEnv`**.
 */
import { readAppCredentialsFromEnv, readTokenFilePathFromEnv } from "../../_shared/session-env.js";
import { TorrowAuth } from "@torrow/sdk-auth";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { AccountType } from "@torrow/sdk-client";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { createImapObtainCodeFromEnv } from "../../_shared/session-otp-email.js";
import {
  logSendCodeSummary,
  printRequestTokenAuthHeaderMissing,
  printSendCodeRateLimitExceeded,
  readTorrowAuthAccountFromEnv,
} from "../../_shared/session-otp-sendcode.js";

async function main(): Promise<void> {
  const appCredentials = readAppCredentialsFromEnv();
  const authAccount = readTorrowAuthAccountFromEnv();
  if (authAccount.accountType !== AccountType.Email) {
    console.error("Email OTP demo expects TORROW_AUTH_ACCOUNT_TYPE=Email.");
    process.exit(1);
  }

  // Persist токенов в JSON-файл
  const tokenStorage = new FileTokenStorage(readTokenFilePathFromEnv());
  const deviceInfo = await readDeviceInfoFromEnv(tokenStorage);

  console.log(
    JSON.stringify({
      event: "login_with_otp_email_imap",
      accountType: authAccount.accountType,
      tokenFile: tokenStorage.filePath,
      deviceIdPrefix: `${deviceInfo.deviceId?.slice(0, 8) ?? "?"}…`,
    }),
  );

  try {
    // sendCode → onCodeSent → IMAP getCode → requestToken → persist
    const { client, session } = await TorrowAuth.loginWithOtp({
      userAgent: "torrow-sdk-example/functional/login-email-imap",
      appCredentials,
      tokenStorage,
      deviceInfo,
      account: authAccount,
      onCodeSent: logSendCodeSummary,

      // getCode + assert Email/IMAP из .env (иначе exit с понятной ошибкой)
      getCode: createImapObtainCodeFromEnv(),
    });

    // Получение профиля пользователя — проверка Bearer
    const profiles = await client.user.profiles.list();
    const out = session.getTokenSnapshot();
    console.log(
      JSON.stringify(
        {
          ok: true,
          status: session.status,
          profileCount: profiles.length,
          accessTokenPrefix: (out.accessToken ?? "").slice(0, 12),
          refreshTokenPrefix: (out.refreshToken ?? "").slice(0, 12),
          accessExpiresAtMs: out.accessExpiresAtMs ?? null,
          tokenFile: tokenStorage.filePath,
          note: "tokens persisted via FileTokenStorage",
        },
        null,
        2,
      ),
    );
  } catch (e: unknown) {
    if (
      e instanceof TorrowSdkError &&
      e.detail?.domain === TorrowSdkErrorDomain.Otp &&
      e.detail.reason === OtpErrorReason.CodeRequestLimitExceeded
    ) {
      printSendCodeRateLimitExceeded(e);
      process.exit(1);
    }
    if (
      e instanceof TorrowSdkError &&
      e.detail?.domain === TorrowSdkErrorDomain.Otp &&
      e.detail.reason === OtpErrorReason.AuthHeaderMissing
    ) {
      printRequestTokenAuthHeaderMissing(e);
      process.exit(1);
    }
    throw e;
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
