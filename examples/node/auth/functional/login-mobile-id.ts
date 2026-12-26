import { TorrowSdkError, TorrowSdkErrorDomain, OtpErrorReason } from "@torrow/sdk-client";
/**
 * **Канон:** Mobile ID — **`TorrowAuth.loginWithOtp`** + **`supportedMethods: [MtsMobileId]`**.
 *
 * **`onCodeSent`**: сразу нужный UI по `usedMethod` (push / SMS-форма).
 * **`getCode`**: только ввод (classic SMS или SMS после Mobile ID poll).
 *
 * Env: **`TORROW_AUTH_ACCOUNT_NAME`**,
 * **`TORROW_AUTH_ACCOUNT_TYPE=Phone`**;
 * опционально **`TORROW_CLIENT_ID`** / **`TORROW_CLIENT_SECRET`** (override дефолта SDK).
 */
import { readAppCredentialsFromEnv, readTokenFilePathFromEnv } from "../../_shared/session-env.js";
import { TorrowAuth } from "@torrow/sdk-auth";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { AccountType, VerificationMethod } from "@torrow/sdk-client";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { createStdinObtainCode } from "../../_shared/session-otp-interactive.js";
import {
  logSendCodeSummary,
  printRequestTokenAuthHeaderMissing,
  printSendCodeRateLimitExceeded,
  readTorrowAuthAccountFromEnv,
} from "../../_shared/session-otp-sendcode.js";

async function main(): Promise<void> {
  // App credentials (Basic) для /api/v1/auth/*
  const appCredentials = readAppCredentialsFromEnv();

  // Телефон обязателен для Mobile ID
  const account = readTorrowAuthAccountFromEnv();
  if (account.accountType !== AccountType.Phone) {
    console.error("Mobile ID demo expects TORROW_AUTH_ACCOUNT_TYPE=Phone.");
    process.exit(1);
  }

  // Persist токенов в JSON-файл
  const tokenStorage = new FileTokenStorage(readTokenFilePathFromEnv());
  const deviceInfo = await readDeviceInfoFromEnv(tokenStorage);

  console.log(
    JSON.stringify({
      event: "login_with_otp_mobile_id",
      supportedMethods: [VerificationMethod.MtsMobileId],
      note: "onCodeSent → wait push; getCode only on AwaitingSmsCode",
    }),
  );

  try {
    // Capability MtsMobileId → сервер обычно выбирает push; getCode на happy-path не зовётся
    const { client, session } = await TorrowAuth.loginWithOtp({
      userAgent: "torrow-sdk-example/functional/login-mobile-id",
      appCredentials,
      tokenStorage,
      deviceInfo,
      account,
      supportedMethods: [VerificationMethod.MtsMobileId],
      onCodeSent: async (challenge) => {
        // usedMethod с сервера — сразу нужный экран (не ждать getCode)
        logSendCodeSummary(challenge);
        if (challenge.usedMethod === VerificationMethod.MtsMobileId) {
          console.log(
            JSON.stringify({
              ui: "mobile_id_waiting",
              codeLength: challenge.codeLength ?? 0,
              pollIntervalSeconds: challenge.pollIntervalSeconds ?? null,
              hint: "показать ожидание push без формы кода",
            }),
          );
        } else if (challenge.usedMethod === VerificationMethod.Sms) {
          console.log(
            JSON.stringify({
              ui: "sms_code_form",
              codeLength: challenge.codeLength ?? null,
              hint: "сервер выбрал SMS — сразу форма ввода кода",
            }),
          );
        }
      },

      // stdin только на SMS-fallback (AwaitingSmsCode), когда не смогли доставить Mobile ID на телефон
      // если Mobile ID сработал, то getCode не зовётся
      getCode: createStdinObtainCode(account.accountType),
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
          tokenFile: tokenStorage.filePath,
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
