import { TorrowSdkError, TorrowSdkErrorDomain, OtpErrorReason } from "@torrow/sdk-client";
/**
 * Captcha в OTP **`sendCode`** через **`TorrowAuth.loginWithOtp`** (не **`loginWithLink`**).
 *
 * **API канон** (`loginWithOtp({ captcha })`). **Synthetic `randomUUID` — только демо**
 * (как в тестах Identity); в UI-приложении — token виджета (`YandexSmartCaptcha` / `GoogleRecaptcha`).
 * Если в файле уже есть валидная сессия — только **`connect`** (captcha не уйдёт).
 *
 * Auth/env — **`examples/node/_shared/README.md`**.
 */
import { readAppCredentialsFromEnv, readTokenFilePathFromEnv } from "../../_shared/session-env.js";
import { TorrowAuth, TokenSessionStatus } from "@torrow/sdk-auth";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { randomUUID } from "node:crypto";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { assertExampleSessionHasAccess } from "../../_shared/session-otp-chain.js";
import { createStdinObtainCode } from "../../_shared/session-otp-interactive.js";
import {
  logSendCodeSummary,
  printRequestTokenAuthHeaderMissing,
  printSendCodeRateLimitExceeded,
  readTorrowAuthAccountFromEnv,
} from "../../_shared/session-otp-sendcode.js";

function generateDemoCaptchaToken(): string {
  return randomUUID();
}

async function main(): Promise<void> {
  // Synthetic captcha token (в UI — из виджета Yandex/Google)
  const captcha = generateDemoCaptchaToken();
  const appCredentials = readAppCredentialsFromEnv();

  // Persist токенов; если сессия уже живая — captcha не уйдёт в sendCode
  const tokenStorage = new FileTokenStorage(readTokenFilePathFromEnv());
  const deviceInfo = await readDeviceInfoFromEnv(tokenStorage);

  // Сначала restore без OTP
  let handle = await TorrowAuth.connect({
    userAgent: "torrow-sdk-example/functional/login-captcha",
    appCredentials,
    tokenStorage,
    deviceInfo,
  });

  // Вход нужен только без токенов или с истёкшими; `RegistrationRequired` — уже вошли, нужна регистрация.
  const status = handle.session.status;
  if (status === TokenSessionStatus.Unauthenticated || status === TokenSessionStatus.Expired) {
    if (!appCredentials) {
      assertExampleSessionHasAccess(handle.session);
    } else {
      // Нет access — полный OTP с captcha в sendCode
      const account = readTorrowAuthAccountFromEnv();
      const obtainCode = createStdinObtainCode(account.accountType);

      try {
        handle = await TorrowAuth.loginWithOtp({
          userAgent: "torrow-sdk-example/functional/login-captcha",
          appCredentials,
          tokenStorage,
          deviceInfo,
          account,
          captcha,
          onCodeSent: logSendCodeSummary,
          getCode: obtainCode,
        });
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
  }
  assertExampleSessionHasAccess(handle.session);

  // Получение профиля пользователя — проверка Bearer
  const profiles = await handle.client.user.profiles.list();
  console.log(
    JSON.stringify({
      captchaSource: "generated_demo_uuid",
      captchaPrefix: `${captcha.slice(0, 8)}…`,
      status: handle.session.status,
      accountType: process.env.TORROW_AUTH_ACCOUNT_TYPE?.trim() || null,
      accountName: process.env.TORROW_AUTH_ACCOUNT_NAME?.trim() || null,
      profilesCount: profiles.length,
      note: "OTP sendCode captcha path — not TorrowAuth.loginWithLink",
    }),
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
