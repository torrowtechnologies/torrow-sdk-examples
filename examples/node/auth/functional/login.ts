/**
 * Вход существующего пользователя **одним вызовом с колбэками**: `TorrowAuth.loginWithOtp`.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий есть в `raw/`, `object/`, `wizard/`.
 * Для приложения, где ответ человека можно получить внутри вызова: `onCodeSent` рисует экран «код отправлен»,
 * `getCode` ждёт ввода (при неверном коде SDK спросит снова, пока есть попытки).
 * 1. `account` — учётная запись из env;
 * 2. `loggedIn` — `loginWithOtp` → `session.status` `Authenticated`, `profiles.list` не пуст;
 * 3. `loggedOut` — `session.logout()`: статус `Unauthenticated`, хранилище пусто.
 *
 * Ничего не создаёт. Env: **`TORROW_AUTH_ACCOUNT_NAME`**, **`TORROW_AUTH_ACCOUNT_TYPE`** (`Phone` \| `Email`);
 * опционально **`TORROW_AUTH_COUNTRY`** (регион новой учётной записи). Код — из IMAP-ящика примеров
 * (`TORROW_IMAP_*`, если адрес — ящик примеров) или stdin. Сохранение сессии в файл —
 * `functional/login-email-imap.ts`; флоу — **`docs/guides/auth.md`**.
 * Запуск: npx tsx --env-file=.env examples/node/auth/functional/login.ts
 */
import { MemoryTokenStorage, TokenSessionStatus, TorrowAuth, type TokenSession } from "@torrow/sdk-auth";
import {
  AccountType,
  OtpErrorReason,
  TorrowSdkError,
  TorrowSdkErrorDomain,
  VerificationMethod,
} from "@torrow/sdk-client";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { readAppCredentialsFromEnv } from "../../_shared/session-env.js";
import {
  logSendCodeSummary,
  printRequestTokenAuthHeaderMissing,
  printSendCodeRateLimitExceeded,
  readTorrowAuthAccountFromEnv,
  regionStorageIdFromAuthEnv,
} from "../../_shared/session-otp-sendcode.js";
import { createLoginGetCode } from "../../_shared/test-user.js";

const USER_AGENT = "torrow-sdk-example/auth/functional/login";

/** Текущий статус сессии; через функцию, чтобы проверка выше не сужала тип для следующих шагов. */
function currentStatus(session: TokenSession): TokenSessionStatus {
  return session.status;
}

async function main(): Promise<void> {
  // Учётная запись из .env: { accountType: Email | Phone, accountName }.
  const account = readTorrowAuthAccountFromEnv();

  // Токены — в памяти, до конца примера. Чтобы вход переживал перезапуск: FileTokenStorage или LocalStorageTokenStorage.
  const tokenStorage = new MemoryTokenStorage();
  console.log(JSON.stringify({ step: "account", accountType: account.accountType, accountName: account.accountName }));

  try {
    // sendCode → onCodeSent(challenge) → Mobile ID poll или getCode → токены → сессия.
    const { client, session } = await TorrowAuth.loginWithOtp({
      userAgent: USER_AGENT,

      // Ключ разработчика: TORROW_CLIENT_ID / TORROW_CLIENT_SECRET из .env, иначе встроенный ключ SDK.
      appCredentials: readAppCredentialsFromEnv(),
      tokenStorage,

      // Id и тип устройства; без deviceId SDK сгенерирует его сам.
      deviceInfo: await readDeviceInfoFromEnv(),
      account,
      regionStorageId: regionStorageIdFromAuthEnv(),

      // Порядок задаёт приоритет способов для телефона; фактический usedMethod выбирает сервер.
      supportedMethods:
        account.accountType === AccountType.Phone
          ? [VerificationMethod.TelegramGateway, VerificationMethod.MtsMobileId, VerificationMethod.Sms]
          : undefined,

      // Код отправлен: приложение показывает поле ввода, пример печатает способ отправки.
      onCodeSent: logSendCodeSummary,

      // Код от человека: приложение ждёт ввода в форме, пример спрашивает в терминале (или читает письмо по IMAP).
      getCode: createLoginGetCode(account),
    });

    const profiles = await client.user.profiles.list();
    const statusAtLogin = currentStatus(session);
    console.log(JSON.stringify({ step: "loggedIn", status: statusAtLogin, profileCount: profiles.length }));
    if (statusAtLogin !== TokenSessionStatus.Authenticated || profiles.length === 0) {
      throw new Error("Сессия не Authenticated или у пользователя нет профилей");
    }

    // Выход: сессия отзывает refresh и очищает хранилище.
    await session.logout();
    const stored = await tokenStorage.load();
    const storageEmpty = !stored.accessToken && !stored.refreshToken;
    const statusAfterLogout = currentStatus(session);
    console.log(JSON.stringify({ step: "loggedOut", status: statusAfterLogout, storageEmpty }));
    if (statusAfterLogout !== TokenSessionStatus.Unauthenticated || !storageEmpty) {
      throw new Error("Сессия не закрыта");
    }
  } catch (error: unknown) {
    // Типовые отказы отправки кода — с подсказкой, без тела ответа.
    if (error instanceof TorrowSdkError && error.detail?.domain === TorrowSdkErrorDomain.Otp) {
      if (error.detail.reason === OtpErrorReason.CodeRequestLimitExceeded) {
        printSendCodeRateLimitExceeded(error);
      } else if (error.detail.reason === OtpErrorReason.AuthHeaderMissing) {
        printRequestTokenAuthHeaderMissing(error);
      }
    }
    throw error;
  }

  console.log("auth/functional/login — OK");
}

main().catch((error: unknown) => {
  console.error("auth/functional/login — FAILED");
  console.error(error);
  process.exit(1);
});
