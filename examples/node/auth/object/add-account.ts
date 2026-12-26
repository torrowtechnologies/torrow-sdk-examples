/**
 * Добавление учётной записи (способа входа) **по шагам**: `session.createAddAccountFlow()` — `start({ account })`
 * отправляет код на добавляемый адрес, продолжение переживает JSON, `complete({ challenge, code })` добавляет адрес.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий — в `raw/`, `functional/`, `wizard/`.
 * 1. `account` — временный пользователь на новом подадресе A;
 * 2. `addRejected` — адрес владельца ящика занят его пользователем → `AccountTaken`, код не отправлен;
 * 3. `addCodeSent` → `wrongAddCode` → `added` — новый подадрес B: неверный код, затем код из письма;
 * 4. `deleted` — удаление пользователя (вместе с обеими учётными записями).
 *
 * Самодостаточный: на сервере ничего не остаётся. Env: **`TORROW_IMAP_*`** — коды на подадреса ящика.
 * Запуск: npx tsx --env-file=.env examples/node/auth/object/add-account.ts
 */
import type { AddAccountChallenge } from "@torrow/sdk-auth";
import {
  AccountErrorReason,
  AccountType,
  OtpErrorReason,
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

const USER_AGENT = "torrow-sdk-example/auth/object/add-account";

async function main(): Promise<void> {
  const [a, b] = requireNewTestSubaddressAccounts(2);

  // 1. Временный пользователь: вход адресом A с регистрацией.
  const { session } = await loginTestAccount(a!, USER_AGENT, { register: true });
  console.log(JSON.stringify({ step: "account", accountName: a!.accountName }));
  try {
    // 2. Адрес владельца ящика уже принадлежит другому пользователю: отказ AccountTaken, код не отправляется.
    const ownerAddress = { accountType: AccountType.Email, accountName: process.env.TORROW_IMAP_USER!.trim() } as const;
    const rejected = await session
      .createAddAccountFlow()
      .start({ account: ownerAddress })
      .catch((error) => error);
    const reason =
      rejected instanceof TorrowSdkError && rejected.detail?.domain === TorrowSdkErrorDomain.Account
        ? rejected.detail.reason
        : null;
    console.log(JSON.stringify({ step: "addRejected", reason }));
    if (reason !== AccountErrorReason.AccountTaken) {
      throw new Error("Занятый адрес не отклонён как AccountTaken");
    }

    // 3. Экран «отправить код»: код уходит на новый адрес B.
    const started = await session.createAddAccountFlow().start({ account: b! });
    console.log(
      JSON.stringify({ step: "addCodeSent", accountName: started.accountName, codeLength: started.codeLength }),
    );

    // Продолжение переживает перезагрузку (JSON). Письмо ждём сразу — хелпер берёт письма после начала ожидания.
    const challenge = JSON.parse(JSON.stringify(started)) as AddAccountChallenge;
    const codeFromMail = createLoginGetCode(b!)({ challenge });

    // Экран «введите код» на новом экземпляре flow: неверный код — CodeInvalid с остатком попыток, вводить снова.
    const wrong = await session
      .createAddAccountFlow()
      .complete({ challenge, code: "0".repeat(challenge.codeLength ?? 6) })
      .catch((error) => error);
    const wrongDetail =
      wrong instanceof TorrowSdkError && wrong.detail?.domain === TorrowSdkErrorDomain.Otp ? wrong.detail : undefined;
    console.log(
      JSON.stringify({
        step: "wrongAddCode",
        lastError: wrongDetail?.reason ?? null,
        attemptsLeft: wrongDetail?.attemptsLeft ?? null,
      }),
    );
    if (wrongDetail?.reason !== OtpErrorReason.CodeInvalid) {
      throw new Error("Неверный код не дал CodeInvalid");
    }

    // Код из письма: учётная запись добавлена.
    await session.createAddAccountFlow().complete({ challenge, code: await codeFromMail });
    const accounts = (await session.client.user.accounts.list()).map((account) => account.name);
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

  console.log("auth/object/add-account — OK");
}

main().catch((error: unknown) => {
  console.error("auth/object/add-account — FAILED");
  console.error(error);
  process.exit(1);
});
