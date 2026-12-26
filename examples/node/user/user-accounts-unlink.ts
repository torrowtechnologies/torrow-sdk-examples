/**
 * Отвязка учётной записи (способа входа): `client.user.accounts.delete({ accountType, accountName })` — без кода,
 * пользователь остаётся. Последнюю учётную запись отвязать нельзя: удаляется только пользователь целиком.
 * «Сменить email» = добавить новый адрес и отвязать старый.
 *
 * 1. `account` — временный пользователь на новом подадресе A;
 * 2. `added` — добавлен подадрес B (`session.addAccount`, код из письма);
 * 3. `unlinked` — B отвязан, остался только A;
 * 4. `unlinkLastRejected` — отвязать последнюю A нельзя → `AccountErrorReason.LastAccount`;
 * 5. `deleted` — удаление пользователя.
 *
 * Самодостаточный: на сервере ничего не остаётся. Env: **`TORROW_IMAP_*`** — коды на подадреса ящика.
 * Запуск: npx tsx --env-file=.env examples/node/user/user-accounts-unlink.ts
 */
import { AccountErrorReason, TorrowSdkError, TorrowSdkErrorDomain } from "@torrow/sdk-client";
import {
  createDeleteUserGetCode,
  createLoginGetCode,
  loginTestAccount,
  logDeleteCodeSent,
  requireNewTestSubaddressAccounts,
} from "../_shared/test-user.js";

const USER_AGENT = "torrow-sdk-example/user/user-accounts-unlink";

async function main(): Promise<void> {
  const [a, b] = requireNewTestSubaddressAccounts(2);

  // 1. Временный пользователь: вход адресом A с регистрацией.
  const { session } = await loginTestAccount(a!, USER_AGENT, { register: true });
  const { client } = session;
  console.log(JSON.stringify({ step: "account", accountName: a!.accountName }));
  try {
    // 2. Второй способ входа B: код уходит на B.
    await session.addAccount({
      account: b!,
      onCodeSent: () => undefined,
      getCode: ({ challenge }) => createLoginGetCode(b!)({ challenge }),
    });
    console.log(JSON.stringify({ step: "added", accounts: (await client.user.accounts.list()).map((x) => x.name) }));

    // 3. Отвязка B без кода: сервер возвращает число отвязанных учётных записей.
    const unlinked = await client.user.accounts.delete({ accountType: b!.accountType, accountName: b!.accountName });
    const left = (await client.user.accounts.list()).map((account) => account.name);
    console.log(JSON.stringify({ step: "unlinked", unlinked, accounts: left }));
    if (unlinked !== 1 || left.length !== 1 || left[0] !== a!.accountName) {
      throw new Error("После отвязки B должна остаться только A");
    }

    // 4. Последнюю учётную запись отвязать нельзя: отказ домена Account — LastAccount.
    const last = await client.user.accounts
      .delete({ accountType: a!.accountType, accountName: a!.accountName })
      .catch((error) => error);
    const reason =
      last instanceof TorrowSdkError && last.detail?.domain === TorrowSdkErrorDomain.Account
        ? last.detail.reason
        : null;
    console.log(JSON.stringify({ step: "unlinkLastRejected", reason }));
    if (reason !== AccountErrorReason.LastAccount) {
      throw new Error("Отвязка последней учётной записи не отклонена как LastAccount");
    }
  } finally {
    // 5. Удаление пользователя (код — на A).
    const { deletedCount } = await session.deleteUser({
      onCodeSent: logDeleteCodeSent,
      getCode: createDeleteUserGetCode(),
    });
    console.log(JSON.stringify({ step: "deleted", deletedCount }));
  }

  console.log("user/user-accounts-unlink — OK");
}

main().catch((error: unknown) => {
  console.error("user/user-accounts-unlink — FAILED");
  console.error(error);
  process.exit(1);
});
