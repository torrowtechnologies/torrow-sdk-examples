/**
 * Мастер удаления: **исчерпание попыток ввода кода**. Сервер даёт на код удаления 3 попытки; после третьего неверного
 * кода мастер заканчивается шагом `Failed` / `CodeAttemptsExceeded` — пользователь не удалён, нужен новый процесс.
 *
 * 1. `account` — новый подадрес: вход с регистрацией;
 * 2. `wrongDeleteCode` — неверный код трижды: дважды тот же шаг кода с `lastError: CodeInvalid` и остатком попыток;
 * 3. `attemptsExceeded` — после третьего — `Failed` / `CodeAttemptsExceeded`;
 * 4. `deleted` — очистка: новый процесс удаления (`start` после лимита отправки — шаг `Waiting`) и код из письма.
 *
 * Мастер создаётся на каждый шаг на клиенте сессии, состояние — JSON (как у хоста без сессии, MCP).
 * Самодостаточный: на сервере ничего не остаётся. Env: **`TORROW_IMAP_*`** — коды на подадрес ящика.
 * Запуск: npx tsx --env-file=.env examples/node/auth/wizard/delete-code-attempts.ts
 */
import { AuthWizardFailReason, AuthWizardStatus, TorrowAuth } from "@torrow/sdk-auth";
import { loginTestAccount, requireNewTestSubaddressAccount } from "../../_shared/test-user.js";
import { codeForStep, throughJson, waitOut } from "../../_shared/wizard-host.js";

const USER_AGENT = "torrow-sdk-example/auth/wizard/delete-code-attempts";

/** Сколько неверных кодов вводит пример: столько попыток сервер даёт на код удаления. */
const WRONG_CODES = 3;

async function main(): Promise<void> {
  // 1. Временный пользователь на новом подадресе.
  const account = requireNewTestSubaddressAccount();
  const { session } = await loginTestAccount(account, USER_AGENT, { register: true });
  console.log(JSON.stringify({ step: "account", accountName: account.accountName }));
  const deleteUser = () => TorrowAuth.createDeleteUserWizard({ client: session.client });

  // 2. Код удаления отправлен; вводим заведомо неверный код, пока попытки не кончатся.
  let result = await deleteUser().start();
  for (let attempt = 1; attempt <= WRONG_CODES; attempt += 1) {
    if (result.step.status !== AuthWizardStatus.InputRequired) {
      break;
    }
    result = await deleteUser().next(throughJson(result.state), {
      code: "0".repeat(result.step.detail.codeLength ?? 6),
    });
    if (result.step.status === AuthWizardStatus.InputRequired) {
      console.log(
        JSON.stringify({
          step: "wrongDeleteCode",
          attempt,
          lastError: result.step.detail.lastError ?? null,
          attemptsLeft: result.step.detail.attemptsLeft ?? null,
        }),
      );
    }
  }

  // 3. Попытки исчерпаны: Failed, пользователь не удалён.
  const reason = result.step.status === AuthWizardStatus.Failed ? result.step.detail.reason : null;
  console.log(JSON.stringify({ step: "attemptsExceeded", status: result.step.status, reason }));
  if (reason !== AuthWizardFailReason.CodeAttemptsExceeded) {
    throw new Error("После трёх неверных кодов нет Failed / CodeAttemptsExceeded");
  }

  // 4. Очистка: новый процесс. Новый код сервер шлёт не чаще раза в 10 с — пережидаем шаг Waiting.
  result = await deleteUser().start();
  while (result.step.status === AuthWizardStatus.Waiting) {
    await waitOut(result.step.detail);
    result = await deleteUser().next(throughJson(result.state));
  }
  if (result.step.status !== AuthWizardStatus.InputRequired) {
    throw new Error(`Новый процесс удаления не дал шаг кода: ${result.step.status}`);
  }
  result = await deleteUser().next(throughJson(result.state), { code: await codeForStep(result.step.detail) });
  console.log(JSON.stringify({ step: "deleted", status: result.step.status, detail: result.step.detail }));
  if (result.step.status !== AuthWizardStatus.Completed) {
    throw new Error("Пользователь не удалён");
  }

  console.log("auth/wizard/delete-code-attempts — OK");
}

main().catch((error: unknown) => {
  console.error("auth/wizard/delete-code-attempts — FAILED");
  console.error(error);
  process.exit(1);
});
