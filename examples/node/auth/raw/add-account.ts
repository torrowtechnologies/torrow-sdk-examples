/**
 * Добавление учётной записи (способа входа) **прямыми вызовами API**: `client.user.accounts.initAdd` отправляет код
 * на добавляемый адрес, `completeAdd` подтверждает его. Продолжение кода и разбор неверного кода пример делает сам.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий — в `object/`, `functional/`, `wizard/`.
 * 1. `account` — временный пользователь на новом подадресе A;
 * 2. `addRejected` — адрес владельца ящика занят его пользователем → `AccountTaken`, код не отправлен;
 * 3. `addCodeSent` → `wrongAddCode` → `added` — новый подадрес B: неверный код, затем код из письма;
 * 4. `deleted` — удаление пользователя (вместе с обеими учётными записями).
 *
 * Самодостаточный: на сервере ничего не остаётся. Env: **`TORROW_IMAP_*`** — коды на подадреса ящика.
 * Запуск: npx tsx --env-file=.env examples/node/auth/raw/add-account.ts
 */
import {
  AccountErrorReason,
  AccountType,
  ApiErrorName,
  TorrowSdkError,
  TorrowSdkErrorDomain,
} from "@torrow/sdk-client";
import {
  createDeleteUserGetCode,
  createLoginGetCode,
  loginTestAccount,
  logDeleteCodeSent,
  requireNewTestSubaddressAccounts,
} from "../../_shared/test-user.js";

const USER_AGENT = "torrow-sdk-example/auth/raw/add-account";

async function main(): Promise<void> {
  const [a, b] = requireNewTestSubaddressAccounts(2);

  // 1. Временный пользователь: вход адресом A с регистрацией. Дальше — его клиент.
  const { session } = await loginTestAccount(a!, USER_AGENT, { register: true });
  const { client } = session;
  console.log(JSON.stringify({ step: "account", accountName: a!.accountName }));
  try {
    // 2. Адрес владельца ящика уже принадлежит другому пользователю: initAdd отказывает до отправки кода.
    // Фасад относит отказ к домену Account — причина в error.detail.reason.
    const ownerAddress = { accountType: AccountType.Email, accountName: process.env.TORROW_IMAP_USER!.trim() };
    const rejected = await client.user.accounts.initAdd({ ...ownerAddress, language: "ru" }).catch((error) => error);
    const reason =
      rejected instanceof TorrowSdkError && rejected.detail?.domain === TorrowSdkErrorDomain.Account
        ? rejected.detail.reason
        : null;
    console.log(JSON.stringify({ step: "addRejected", reason }));
    if (reason !== AccountErrorReason.AccountTaken) {
      throw new Error("Занятый адрес не отклонён как AccountTaken");
    }

    // 3. Новый адрес B: код уходит на B. Длина кода — из ответа (0 — сервер её не знает; у письма 6).
    const init = await client.user.accounts.initAdd({ ...b!, language: "ru" });
    const codeLength = init.codeLength || 6;
    console.log(JSON.stringify({ step: "addCodeSent", accountName: b!.accountName, codeLength }));

    // Письмо ждём сразу: хелпер берёт письма, пришедшие после начала ожидания.
    const codeFromMail = createLoginGetCode(b!)({
      challenge: { sessionId: init.sessionId!, ...b!, codeLength, expiresAtMs: Date.now() + 600_000 },
    });

    // Заведомо неверный код: сервер отвечает WRONG_SESSION_ACCESS_CODE, остаток попыток — в parameters.attempts_left.
    const wrong = await client.user.accounts
      .completeAdd({ sessionId: init.sessionId!, code: "0".repeat(codeLength) })
      .catch((error) => error);
    const wrongName = wrong instanceof TorrowSdkError ? wrong.http?.apiErrorName : undefined;
    console.log(
      JSON.stringify({
        step: "wrongAddCode",
        apiErrorName: wrongName ?? null,
        attemptsLeft: wrong instanceof TorrowSdkError ? (wrong.serverError?.parameters?.attempts_left ?? null) : null,
      }),
    );
    if (wrongName !== ApiErrorName.WrongSessionCode) {
      throw new Error("Неверный код не дал WRONG_SESSION_ACCESS_CODE");
    }

    // Попытки остались: та же сессия кода, код из письма.
    await client.user.accounts.completeAdd({ sessionId: init.sessionId!, code: await codeFromMail });
    const accounts = (await client.user.accounts.list()).map((account) => account.name);
    console.log(JSON.stringify({ step: "added", accounts }));
    if (!accounts.includes(b!.accountName)) {
      throw new Error("B нет среди учётных записей пользователя");
    }
  } finally {
    // 4. Удаление пользователя убирает и все его учётные записи (код — на одну из них).
    const { deletedCount } = await session.deleteUser({
      onCodeSent: logDeleteCodeSent,
      getCode: createDeleteUserGetCode(),
    });
    console.log(JSON.stringify({ step: "deleted", deletedCount }));
  }

  console.log("auth/raw/add-account — OK");
}

main().catch((error: unknown) => {
  console.error("auth/raw/add-account — FAILED");
  console.error(error);
  process.exit(1);
});
