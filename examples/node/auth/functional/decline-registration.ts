/**
 * Отказ от регистрации с выходом **одним вызовом с колбэками**: `loginWithOtp` + `onRegistrationRequired`.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий есть в `raw/`, `object/`, `wizard/`.
 * Первый вход с новым email создаёт учётную запись без пользователя. SDK не знает, хотел пользователь войти или
 * зарегистрироваться: колбэк приложения решает — здесь `Decline` со своим кодом отказа.
 * 1. `account` — новый подадрес IMAP-ящика примеров;
 * 2. `registrationRequired` — SDK зовёт колбэк;
 * 3. `declined` — колбэк возвращает `Decline`: SDK делает `logout` и бросает `Cancelled` / `RegistrationDeclined` с
 *    кодом приложения;
 * 4. `loggedOut` — хранилище пусто;
 * 5. `cleanup` — учётная запись без пользователя осталась на сервере (её создал вход по коду). Общий хелпер входит
 *    снова, регистрирует и удаляет пользователя — учётная запись уходит вместе с ним.
 *
 * Довести прерванный прогон до удаления: повторный запуск с `TORROW_REGISTER_ACCOUNT_NAME=<адрес из лога>` и
 * `TORROW_REGISTER_ACCOUNT_TYPE=Email`. Если у учётной записи уже есть пользователь, колбэк не зовётся — пример
 * сразу переходит к очистке.
 *
 * Env: **`TORROW_IMAP_*`** — коды на подадрес ящика; **`TORROW_AUTH_COUNTRY`** — регион новой учётной записи.
 * Запуск: npx tsx --env-file=.env examples/node/auth/functional/decline-registration.ts
 */
import { MemoryTokenStorage, RegistrationDecisionKind, TorrowAuth } from "@torrow/sdk-auth";
import {
  AuthSessionErrorReason,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  TorrowSdkErrorDomain,
} from "@torrow/sdk-client";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { readAppCredentialsFromEnv } from "../../_shared/session-env.js";
import { logSendCodeSummary } from "../../_shared/session-otp-sendcode.js";
import {
  cleanupTestAccount,
  createLoginGetCode,
  testAccountFromEnvOrNew,
  withCodeRequestBackoff,
} from "../../_shared/test-user.js";

const USER_AGENT = "torrow-sdk-example/auth/functional/decline-registration";

/** Код отказа в словаре приложения: например, пользователь не принял условия. */
const DECLINE_CODE = "terms-not-accepted";

async function main(): Promise<void> {
  const account = testAccountFromEnvOrNew();
  const tokenStorage = new MemoryTokenStorage();
  console.log(JSON.stringify({ step: "account", accountName: account.accountName }));

  // 1–3. Вход с отказом в колбэке. Повтор после серверного лимита кода — на случай повторного запуска.
  try {
    const { session } = await withCodeRequestBackoff(async () =>
      TorrowAuth.loginWithOtp({
        userAgent: USER_AGENT,
        appCredentials: readAppCredentialsFromEnv(),
        tokenStorage,
        deviceInfo: await readDeviceInfoFromEnv(),
        account,
        onCodeSent: logSendCodeSummary,
        getCode: createLoginGetCode(account),
        onRegistrationRequired: () => {
          console.log(JSON.stringify({ step: "registrationRequired" }));

          return { kind: RegistrationDecisionKind.Decline, declineCode: DECLINE_CODE };
        },
      }),
    );

    // Колбэк не зовётся, если пользователь уже есть (повторный запуск): выйти и перейти к очистке.
    console.log(JSON.stringify({ step: "declined", note: "пользователь уже есть", status: session.status }));
    await session.logout();
  } catch (error) {
    const declined =
      error instanceof TorrowSdkError &&
      error.category === TorrowSdkErrorCategory.Cancelled &&
      error.detail?.domain === TorrowSdkErrorDomain.AuthSession &&
      error.detail.reason === AuthSessionErrorReason.RegistrationDeclined;
    if (!declined) {
      throw error;
    }
    console.log(
      JSON.stringify({ step: "declined", reason: error.detail?.reason, declineCode: error.detail?.declineCode }),
    );
    if (error.detail?.declineCode !== DECLINE_CODE) {
      throw new Error("Отказ без кода приложения");
    }
  }

  // 4. Выход: SDK закрыл сессию — хранилище пусто.
  const stored = await tokenStorage.load();
  const storageEmpty = !stored.accessToken && !stored.refreshToken;
  console.log(JSON.stringify({ step: "loggedOut", storageEmpty }));
  if (!storageEmpty) {
    throw new Error("Хранилище не очищено");
  }

  // 5. Очистка учётной записи без пользователя.
  const deletedCount = await cleanupTestAccount(account, USER_AGENT);
  console.log(JSON.stringify({ step: "cleanup", deletedCount }));
  if (deletedCount < 1) {
    throw new Error("Очистка не удалила пользователя");
  }

  console.log("auth/functional/decline-registration — OK");
}

main().catch((error: unknown) => {
  console.error("auth/functional/decline-registration — FAILED");
  console.error(error);
  process.exit(1);
});
