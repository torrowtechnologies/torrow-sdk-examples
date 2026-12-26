/**
 * Новый пользователь: регистрация и удаление **объектами SDK по шагам**.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий есть в `raw/`, `functional/`, `wizard/`.
 * Для UI с экранами «код отправлен» → «введите код»: продолжение удаления (`DeleteUserChallenge`) можно сохранить
 * в JSON и вызвать `complete` на другом экземпляре flow — например, после перезагрузки. Повторный `start` не нужен:
 * он тратит один из 10 кодов в сутки.
 * 1. `account` — новый подадрес IMAP-ящика примеров;
 * 2. `registrationRequired` — вход по шагам (`createLoginFlow` → `fromTokens`): `session.status`
 *    `RegistrationRequired`;
 * 3. `registered` — `session.registerUser(input)`: статус `Authenticated`, профиль есть;
 * 4. `wrongDeleteCode` — `createDeleteUserFlow().start()` → продолжение через JSON → новый экземпляр flow:
 *    `complete` с заведомо неверным кодом → `OtpErrorReason.CodeInvalid` (удаления не было, сессия жива);
 * 5. `deleted` — `complete` с кодом из письма: пользователь и все его учётные записи удалены, сессия закрыта.
 *
 * Подтверждение намерения («Вы уверены?») в SDK нет — это экран приложения до `start`.
 * Самодостаточный: на сервере ничего не остаётся. Env: **`TORROW_IMAP_*`** — коды на подадрес ящика;
 * **`TORROW_REGISTER_ACCOUNT_NAME`** + **`TORROW_REGISTER_ACCOUNT_TYPE`** — повтор после прерванного прогона.
 * Запуск: npx tsx --env-file=.env examples/node/auth/object/register-and-delete.ts
 */
import { TokenSessionStatus, type DeleteUserChallenge, type TokenSession } from "@torrow/sdk-auth";
import { OtpErrorReason, TorrowSdkError, TorrowSdkErrorDomain } from "@torrow/sdk-client";
import { objectLoginByCode } from "../../_shared/object-auth.js";
import {
  createDeleteUserGetCode,
  logDeleteCodeSent,
  testAccountFromEnvOrNew,
  testUserRegistration,
} from "../../_shared/test-user.js";

const USER_AGENT = "torrow-sdk-example/auth/object/register-and-delete";

/** Текущий статус сессии; через функцию, чтобы проверка выше не сужала тип для следующих шагов. */
function currentStatus(session: TokenSession): TokenSessionStatus {
  return session.status;
}

async function main(): Promise<void> {
  const account = testAccountFromEnvOrNew();
  console.log(JSON.stringify({ step: "account", accountName: account.accountName }));

  // 1. Вход по шагам. У новой учётной записи нет пользователя — сигнал в статусе сессии.
  const { client, session } = await objectLoginByCode(account, USER_AGENT);
  const statusAtLogin = currentStatus(session);
  console.log(JSON.stringify({ step: "registrationRequired", status: statusAtLogin }));
  if (statusAtLogin !== TokenSessionStatus.RegistrationRequired) {
    throw new Error("Учётная запись уже с пользователем — нужен новый адрес");
  }

  // 2. Регистрация: SDK регистрирует, обновляет токен (новый access с userid) и проверяет профили.
  await session.registerUser(testUserRegistration(account));
  const profiles = await client.user.profiles.list();
  const statusAfterRegister = currentStatus(session);
  console.log(JSON.stringify({ step: "registered", status: statusAfterRegister, profileCount: profiles.length }));
  if (statusAfterRegister !== TokenSessionStatus.Authenticated || profiles.length === 0) {
    throw new Error("Пользователь не зарегистрирован или без профилей");
  }

  // 3. Экран «код отправлен»: продолжение сохраняется, как сохранило бы его приложение перед перезагрузкой.
  const saved = JSON.stringify(await session.createDeleteUserFlow().start());
  const challenge = JSON.parse(saved) as DeleteUserChallenge;
  logDeleteCodeSent(challenge);

  // Ждать письмо начинаем сразу: IMAP-хелпер берёт письма, пришедшие после начала ожидания.
  const codePromise = createDeleteUserGetCode()({ challenge });

  // 4. Экран «введите код» на новом экземпляре flow. Неверный код: удаления нет, сессия жива.
  const flow = session.createDeleteUserFlow();
  try {
    await flow.complete({ challenge, code: "0".repeat(challenge.codeLength) });
    throw new Error("Сервер принял заведомо неверный код");
  } catch (error) {
    if (
      !(error instanceof TorrowSdkError) ||
      error.detail?.domain !== TorrowSdkErrorDomain.Otp ||
      error.detail.reason !== OtpErrorReason.CodeInvalid
    ) {
      throw error;
    }
    console.log(
      JSON.stringify({
        step: "wrongDeleteCode",
        reason: error.detail.reason,
        attemptsLeft: error.detail.attemptsLeft ?? null,
        status: session.status,
      }),
    );
  }

  // 5. Верный код из письма: удаление и локальный выход (refresh удалённого пользователя сервер уже не принимает).
  const code = await codePromise;
  const { deletedCount } = await flow.complete({ challenge, code });
  const statusAfterDelete = currentStatus(session);
  console.log(JSON.stringify({ step: "deleted", deletedCount, status: statusAfterDelete }));
  if (deletedCount < 1 || statusAfterDelete !== TokenSessionStatus.Unauthenticated) {
    throw new Error("Пользователь не удалён или сессия не закрыта");
  }

  console.log("auth/object/register-and-delete — OK");
}

main().catch((error: unknown) => {
  console.error("auth/object/register-and-delete — FAILED");
  console.error(error);
  process.exit(1);
});
