/**
 * Новый пользователь: регистрация и удаление **прямыми вызовами методов API**.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий есть в `object/`, `functional/`, `wizard/`.
 * Всё, что формы SDK делают сами, видно в коде примера:
 * 1. `account` — новый подадрес IMAP-ящика примеров;
 * 2. `registrationRequired` — вход по коду (`sendCode` → `requestToken`); в access нет `userid`;
 * 3. `registered` — `client.user.register` → `client.auth.refresh` (новый access с `userid`) → профиль есть;
 * 4. `wrongDeleteCode` — `client.user.initDelete` → `completeDelete` с заведомо неверным кодом: сервер отвечает
 *    HTTP 500 `WRONG_SESSION_ACCESS_CODE` (с `attempts_left`) — ошибку разбирает сам пример по имени;
 * 5. `deleted` — `completeDelete` с кодом из письма: пользователь и все его учётные записи удалены.
 *
 * Самодостаточный: на сервере ничего не остаётся. Env: **`TORROW_IMAP_*`** — коды на подадрес ящика.
 * Запуск: npx tsx --env-file=.env examples/node/auth/raw/register-and-delete.ts
 */
import type { DeleteUserChallenge } from "@torrow/sdk-auth";
import {
  AccountType,
  ApiErrorName,
  readAccessTokenIdentity,
  TorrowSdkError,
  UserRegistrationStatus,
  type SendCodeAccountType,
} from "@torrow/sdk-client";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { rawIdentityClient, rawLoginByCode, rawUserClient } from "../../_shared/raw-auth.js";
import {
  createDeleteUserGetCode,
  requireNewTestSubaddressAccount,
  testUserRegistration,
} from "../../_shared/test-user.js";

const USER_AGENT = "torrow-sdk-example/auth/raw/register-and-delete";

async function main(): Promise<void> {
  const account = requireNewTestSubaddressAccount();
  const deviceInfo = await readDeviceInfoFromEnv();
  const identity = rawIdentityClient(USER_AGENT);
  console.log(JSON.stringify({ step: "account", accountName: account.accountName }));

  // 1. Вход новой учётной записью: в access нет userid — пользователя ещё нет.
  const tokens = { current: await rawLoginByCode(identity, account, deviceInfo) };
  const before = readAccessTokenIdentity(tokens.current.accessToken).registrationStatus;
  console.log(JSON.stringify({ step: "registrationRequired", registrationStatus: before }));
  if (before !== UserRegistrationStatus.NotRegistered) {
    throw new Error("Учётная запись уже с пользователем — нужен новый адрес");
  }

  // 2. Регистрация: метод API токены не обновляет — новый access с userid даёт refresh, его делает пример.
  const user = rawUserClient(USER_AGENT, tokens);
  await user.user.register(testUserRegistration(account));
  if (!tokens.current.refreshToken) {
    throw new Error("Вход без refresh-токена: обновить access после регистрации нечем");
  }
  const refreshed = await identity.auth.refresh(tokens.current.refreshToken, { deviceInfo });
  if (!refreshed.accessToken) {
    throw new Error("refresh после регистрации без access");
  }
  tokens.current = { accessToken: refreshed.accessToken, refreshToken: refreshed.refreshToken ?? undefined };
  const after = readAccessTokenIdentity(tokens.current.accessToken).registrationStatus;
  const profiles = await user.user.profiles.list();
  console.log(JSON.stringify({ step: "registered", registrationStatus: after, profileCount: profiles.length }));
  if (after !== UserRegistrationStatus.Registered || profiles.length === 0) {
    throw new Error("Пользователь не зарегистрирован или без профилей");
  }

  // 3. Код удаления. Ждать письмо начинаем сразу: IMAP-хелпер берёт письма, пришедшие после начала ожидания.
  const init = await user.user.initDelete();
  if (!init.sessionId || !init.accountName || !init.accountType) {
    throw new Error("initDelete без продолжения");
  }

  // Продолжение собираем сами (форма SDK вернула бы его готовым): длина кода — по каналу, 4 в SMS и 6 в письме.
  const accountType = init.accountType as SendCodeAccountType;
  const challenge: DeleteUserChallenge = {
    sessionId: init.sessionId,
    accountType,
    accountName: init.accountName,
    codeLength: accountType === AccountType.Email ? 6 : 4,
    expiresAtMs: Date.now() + (init.sessionLifeTimeInSeconds ?? 600) * 1000,
    attempts: init.attemptCountToUseSession ?? 3,
  };
  const codePromise = createDeleteUserGetCode()({ challenge });

  // 4. Заведомо неверный код: классификация — по имени ошибки сервера (HTTP-статус 500 ничего не говорит).
  try {
    await user.user.completeDelete({ sessionId: init.sessionId, code: "000000" });
    throw new Error("Сервер принял заведомо неверный код");
  } catch (error) {
    if (!(error instanceof TorrowSdkError) || error.http?.apiErrorName !== ApiErrorName.WrongSessionCode) {
      throw error;
    }
    console.log(
      JSON.stringify({
        step: "wrongDeleteCode",
        apiErrorName: error.http.apiErrorName,
        httpStatus: error.http.status ?? null,
        attemptsLeft: error.serverError?.parameters?.attempts_left ?? null,
      }),
    );
  }

  // 5. Верный код: пользователь и все учётные записи удалены; токены больше не годятся.
  const code = await codePromise;
  const deleted = await user.user.completeDelete({ sessionId: init.sessionId, code });
  const deletedCount = deleted.deletedCount ?? 0;
  console.log(JSON.stringify({ step: "deleted", deletedCount }));
  if (deletedCount < 1) {
    throw new Error("Пользователь не удалён");
  }

  console.log("auth/raw/register-and-delete — OK");
}

main().catch((error: unknown) => {
  console.error("auth/raw/register-and-delete — FAILED");
  console.error(error);
  process.exit(1);
});
