/**
 * Добавление учётной записи (способа входа) **мастером по ключу интеграции** — как у хоста MCP: у хоста только ключ
 * пользователя, мастер создаётся на каждом вызове, состояние между вызовами — JSON без секретов.
 * `createAddAccountWizard({ client })` → `start({ account })` → шаг `AddAccountCode` → `next(state, { code })` →
 * `Completed`.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий — в `raw/`, `object/`, `functional/`.
 * 1. `account` — временный пользователь на новом подадресе A выпускает ключ интеграции (ключом ключи не выпускаются);
 * 2. `addRejected` — адрес владельца ящика занят его пользователем → `Failed` / `AccountTaken`, код не отправлен;
 * 3. `addCodeSent` → `wrongAddCode` → `added` — новый подадрес B: неверный код, затем код из письма;
 * 4. `deleted` — удаление пользователя мастером удаления тем же ключом (ключ сервер отзывает сам).
 *
 * Самодостаточный: на сервере ничего не остаётся. Env: **`TORROW_IMAP_*`** — коды на подадреса ящика.
 * Запуск: npx tsx --env-file=.env examples/node/auth/wizard/add-account.ts
 */
import { AuthWizardFailReason, AuthWizardStatus, TorrowAuth } from "@torrow/sdk-auth";
import { AccountType, TorrowClient } from "@torrow/sdk-client";
import { loginTestAccount, requireNewTestSubaddressAccounts } from "../../_shared/test-user.js";
import { deleteUserWithClient } from "../../_shared/wizard-account.js";
import { codeForStep, throughJson } from "../../_shared/wizard-host.js";

const USER_AGENT = "torrow-sdk-example/auth/wizard/add-account";

async function main(): Promise<void> {
  const [a, b] = requireNewTestSubaddressAccounts(2);

  // 1. Временный пользователь выпускает ключ интеграции своей сессией; дальше хост работает только по ключу.
  const { session } = await loginTestAccount(a!, USER_AGENT, { register: true });
  const { key } = await session.client.apiKeys.create({ name: "SDK wizard/add-account", lifetimeDays: 1 });
  const client = new TorrowClient({ userAgent: USER_AGENT, apiKey: key! });
  console.log(JSON.stringify({ step: "account", accountName: a!.accountName, integrationKey: true }));

  // Каждый вызов хоста — новый мастер на клиенте по ключу; учётных данных в состоянии нет.
  const addAccountWizard = () => TorrowAuth.createAddAccountWizard({ client });
  try {
    // 2. Адрес владельца ящика уже принадлежит другому пользователю: Failed / AccountTaken, код не отправлен.
    const ownerAddress = { accountType: AccountType.Email, accountName: process.env.TORROW_IMAP_USER!.trim() } as const;
    const rejected = await addAccountWizard().start({ account: ownerAddress });
    const reason = rejected.step.status === AuthWizardStatus.Failed ? rejected.step.detail.reason : null;
    console.log(JSON.stringify({ step: "addRejected", reason }));
    if (reason !== AuthWizardFailReason.AccountTaken) {
      throw new Error("Занятый адрес не отклонён как AccountTaken");
    }

    // 3. Новый адрес B: шаг кода. Письмо ждём сразу — хелпер берёт письма после начала ожидания.
    let result = await addAccountWizard().start({ account: b! });
    if (result.step.status !== AuthWizardStatus.InputRequired) {
      throw new Error(`Нет шага кода добавления: ${result.step.status}`);
    }
    console.log(JSON.stringify({ step: "addCodeSent", accountName: result.step.detail.accountName }));
    const codeFromMail = codeForStep(result.step.detail);

    // Заведомо неверный код: тот же шаг с lastError CodeInvalid и остатком попыток.
    result = await addAccountWizard().next(throughJson(result.state), {
      code: "0".repeat(result.step.detail.codeLength ?? 6),
    });
    if (result.step.status !== AuthWizardStatus.InputRequired) {
      throw new Error(`Неверный код не вернул шаг кода: ${result.step.status}`);
    }
    console.log(
      JSON.stringify({
        step: "wrongAddCode",
        lastError: result.step.detail.lastError ?? null,
        attemptsLeft: result.step.detail.attemptsLeft ?? null,
      }),
    );

    // Код из письма: Completed с добавленным адресом.
    result = await addAccountWizard().next(throughJson(result.state), { code: await codeFromMail });
    console.log(JSON.stringify({ step: "added", status: result.step.status, detail: result.step.detail }));
    if (result.step.status !== AuthWizardStatus.Completed) {
      throw new Error("B не добавлен");
    }
  } finally {
    // 4. Удаление пользователя мастером удаления тем же ключом (код — на одну из его учётных записей).
    const deleted = await deleteUserWithClient(client);
    console.log(JSON.stringify({ step: "deleted", status: deleted.step.status, detail: deleted.step.detail }));
  }

  console.log("auth/wizard/add-account — OK");
}

main().catch((error: unknown) => {
  console.error("auth/wizard/add-account — FAILED");
  console.error(error);
  process.exit(1);
});
