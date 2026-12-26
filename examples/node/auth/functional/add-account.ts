/**
 * Добавление учётной записи (способа входа) **одним вызовом с колбэками**: `session.addAccount({ account,
 * onCodeSent, getCode })`. Неверный код SDK переспрашивает сам: `getCode` вызывается снова с `lastError` и остатком
 * попыток.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий — в `raw/`, `object/`, `wizard/`.
 * 1. `account` — временный пользователь на новом подадресе A;
 * 2. `addRejected` — адрес владельца ящика занят его пользователем → `AccountTaken`, код не отправлен;
 * 3. `addCodeSent` → `wrongAddCode` → `added` — новый подадрес B: неверный код, затем код из письма;
 * 4. `deleted` — удаление пользователя (вместе с обеими учётными записями).
 *
 * Самодостаточный: на сервере ничего не остаётся. Env: **`TORROW_IMAP_*`** — коды на подадреса ящика.
 * Запуск: npx tsx --env-file=.env examples/node/auth/functional/add-account.ts
 */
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

const USER_AGENT = "torrow-sdk-example/auth/functional/add-account";

async function main(): Promise<void> {
  const [a, b] = requireNewTestSubaddressAccounts(2);

  // 1. Временный пользователь: вход адресом A с регистрацией.
  const { session } = await loginTestAccount(a!, USER_AGENT, { register: true });
  console.log(JSON.stringify({ step: "account", accountName: a!.accountName }));
  try {
    // 2. Адрес владельца ящика уже принадлежит другому пользователю: отказ AccountTaken до отправки кода,
    // колбэки не вызываются.
    const ownerAddress = { accountType: AccountType.Email, accountName: process.env.TORROW_IMAP_USER!.trim() } as const;
    const rejected = await session
      .addAccount({ account: ownerAddress, onCodeSent: () => undefined, getCode: async () => "" })
      .catch((error) => error);
    const reason =
      rejected instanceof TorrowSdkError && rejected.detail?.domain === TorrowSdkErrorDomain.Account
        ? rejected.detail.reason
        : null;
    console.log(JSON.stringify({ step: "addRejected", reason }));
    if (reason !== AccountErrorReason.AccountTaken) {
      throw new Error("Занятый адрес не отклонён как AccountTaken");
    }

    // 3. Новый адрес B одним вызовом.
    // onCodeSent — «код отправлен»: письмо ждём сразу (хелпер берёт письма после начала ожидания).
    // Первый getCode отдаёт заведомо неверный код; SDK спрашивает снова с lastError — отдаём код из письма.
    let codeFromMail: Promise<string> | undefined;
    let lastError: string | null = null;
    let attemptsLeft: number | null = null;
    await session.addAccount({
      account: b!,
      onCodeSent: (challenge) => {
        console.log(
          JSON.stringify({ step: "addCodeSent", accountName: challenge.accountName, codeLength: challenge.codeLength }),
        );
        codeFromMail = createLoginGetCode(b!)({ challenge });
      },
      getCode: async (ctx) => {
        if (!ctx.lastError) {
          return "0".repeat(ctx.challenge.codeLength ?? 6);
        }
        lastError = ctx.lastError.detail?.reason ?? null;
        attemptsLeft = ctx.attemptsLeft ?? null;

        return codeFromMail!;
      },
    });
    console.log(JSON.stringify({ step: "wrongAddCode", lastError, attemptsLeft }));
    if (lastError !== OtpErrorReason.CodeInvalid) {
      throw new Error("Неверный код не дал CodeInvalid");
    }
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

  console.log("auth/functional/add-account — OK");
}

main().catch((error: unknown) => {
  console.error("auth/functional/add-account — FAILED");
  console.error(error);
  process.exit(1);
});
