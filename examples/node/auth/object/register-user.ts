/**
 * **Канон:** регистрация нового пользователя по шагам — статус **`RegistrationRequired`** + **`session.registerUser`**.
 *
 * Порядок: вход по OTP → `session.status` → `registerUser(...)` → статус `Authenticated`.
 *
 * После первого входа с новым телефоном или email у учётной записи ещё нет пользователя: access без `userid`,
 * статус сессии `RegistrationRequired`. `registerUser` регистрирует, обновляет токены, проверяет `userid` и что сервер создал
 * профили. Повторный запуск с той же учётной записью безопасен: статус уже `Authenticated`, регистрация не нужна.
 *
 * **Исключение из конвенции самодостаточных примеров:** пример создаёт реального пользователя и **не удаляет**
 * его — очистка отдельным примером **`functional/delete-registered-user.ts`** (OTP). Порядок живого прогона —
 * `examples/node/auth/README.md` §«Регистрация и очистка».
 * Нужна новая учётная запись (номер или email, которым ещё не входили).
 *
 * Env:
 * - **`TORROW_REGISTER_ACCOUNT_NAME`** + **`TORROW_REGISTER_ACCOUNT_TYPE`** (`Phone` \| `Email`) — новая учётная запись;
 *   без них при настроенном IMAP берётся новый подадрес ящика `TORROW_IMAP_USER` (`local+sdkreg<время>@domain`,
 *   если почтовый сервис их поддерживает), код читается из IMAP; иначе код — из stdin;
 * - **`TORROW_AUTH_COUNTRY`** — ISO-код страны: регион новой учётной записи (для email без неё — `70` навсегда);
 * - **`TORROW_REGISTER_TOKEN_FILE`** — файл токенов (по умолчанию `examples/.torrow-register-session.json`).
 */
import { TorrowAuth, TokenSessionStatus } from "@torrow/sdk-auth";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import {
  AccountType,
  ApplicationUsageType,
  CommunicationType,
  UserRegistrationOutcome,
  readRegistrationAttribution,
} from "@torrow/sdk-client";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { readAppCredentialsFromEnv, readRegisterTokenFilePathFromEnv } from "../../_shared/session-env.js";
import { logSendCodeSummary, resolveRegionFromAuthEnv } from "../../_shared/session-otp-sendcode.js";
import { createLoginGetCode, testAccountFromEnvOrNew } from "../../_shared/test-user.js";

/** Данные регистрации — литералы примера. */
const PROFILE_NAME = "Пример Регистрации SDK";
const PROFILE_POSITION = "Тестовый пользователь";
/** Партнёрская ссылка, по которой «пришёл» пользователь. */
const LANDING_URL = "https://torrow.net/?partnerId=sdk-example&utm_source=sdk&utm_medium=example";

async function main(): Promise<void> {
  const appCredentials = readAppCredentialsFromEnv();
  const account = testAccountFromEnvOrNew();
  const tokenStorage = new FileTokenStorage(readRegisterTokenFilePathFromEnv());
  const deviceInfo = await readDeviceInfoFromEnv(tokenStorage);
  const base = { userAgent: "torrow-sdk-example/object/register-user", appCredentials, tokenStorage, deviceInfo };

  // 1. Вход: восстановить сессию из файла или войти по OTP. Регион новой учётной записи задаётся здесь.
  // `RegistrationRequired` после connect — прерванная регистрация: вход уже есть, сразу к шагу 2.
  let { client, session } = await TorrowAuth.connect(base);
  if (session.status === TokenSessionStatus.Unauthenticated || session.status === TokenSessionStatus.Expired) {
    console.log(
      JSON.stringify({
        step: "login",
        accountType: account.accountType,
        accountName: account.accountName,
        country: account.country ?? null,
        regionStorageId: resolveRegionFromAuthEnv(account),
      }),
    );
    ({ client, session } = await TorrowAuth.loginWithOtp({
      ...base,
      account,
      onCodeSent: logSendCodeSummary,
      getCode: createLoginGetCode(account),
    }));
  }

  // 2. Статус сессии — по токену, без сети: `RegistrationRequired`, пока у учётной записи нет пользователя.
  const status = session.status;
  console.log(JSON.stringify({ step: "status", status }));

  // 3. Регистрация: согласие подтверждает UI приложения; язык и часовой пояс — по умолчанию (ru, Москва).
  if (status === TokenSessionStatus.RegistrationRequired) {
    const result = await session.registerUser({
      agreement: { accepted: true },
      applicationUsageType: ApplicationUsageType.PersonalByDefaultRegistration,
      attribution: readRegistrationAttribution(LANDING_URL),
      profile: {
        name: PROFILE_NAME,
        position: PROFILE_POSITION,
        communications: [
          {
            type: account.accountType === AccountType.Email ? CommunicationType.Email : CommunicationType.Phone,
            value: account.accountName,
          },
        ],
      },
    });
    console.log(
      JSON.stringify({
        step: "register",
        outcome: result.outcome,
        userId: result.outcome === UserRegistrationOutcome.Registered ? result.user.id : null,
        language: result.outcome === UserRegistrationOutcome.Registered ? result.user.language : null,
        timeZone: result.outcome === UserRegistrationOutcome.Registered ? result.user.timeZone : null,
      }),
    );
  }

  // 4. Проверка: токен с userid, профили созданы, пользовательский API работает.
  const profiles = await client.user.profiles.list();
  console.log(
    JSON.stringify({
      step: "verify",
      status: session.status,
      profileCount: profiles.length,
      firstProfileName: profiles[0]?.name ?? null,
      tokenFile: tokenStorage.filePath,
      note: "пользователь не удаляется (исключение из конвенции примеров)",
    }),
  );

  // После `registerUser` статус сам становится `Authenticated` (новый access с `userid`).
  const registered = session.status === TokenSessionStatus.Authenticated;
  if (!registered || profiles.length === 0) {
    throw new Error("Пользователь не зарегистрирован или без профилей");
  }

  console.log("object/register-user — OK");
}

main().catch((e: unknown) => {
  console.error("object/register-user — FAILED");
  console.error(e);
  process.exit(1);
});
