/**
 * Новый пользователь: регистрация и удаление **мастерами** — вход с регистрацией, затем удаление на клиенте сессии
 * этого входа.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий есть в `raw/`, `object/`, `functional/`.
 * Состояние между шагами — через JSON, как у хоста без сессии (MCP).
 * 1. `account` — новый подадрес IMAP-ящика примеров;
 * 2. `registrationRequired` — мастер входа: код → шаг `Registration` (у учётной записи нет пользователя);
 * 3. `registered` — `next(state, { registration: Register })` → `Completed { registered: true }`: регистрацию с
 *    проверкой `userid` и профилей сделал мастер;
 * 4. `wrongDeleteCode` — `login.openSession(state)` → `createDeleteUserWizard({ client: session.client }).start()` →
 *    шаг `DeleteCode` → заведомо неверный код → тот же шаг с `lastError: CodeInvalid` и остатком попыток. Мастер
 *    удаления создаётся на каждый шаг: учётные данные — клиент хоста, в состоянии их нет (хост MCP по ключу
 *    интеграции передал бы `new TorrowClient({ apiKey })`);
 * 5. `resendCode` — «код не пришёл»: `{ resendCode: true }` сразу после первого кода → живой шаг `Waiting` (сервер шлёт
 *    код не чаще раза в 10 с) → новый код;
 * 6. `deleted` — код из нового письма → `Completed { deletedCount }`.
 *
 * Самодостаточный: на сервере ничего не остаётся. Env: **`TORROW_IMAP_*`** — коды на подадрес ящика.
 * Запуск: npx tsx --env-file=.env examples/node/auth/wizard/register-and-delete.ts
 */
import {
  AuthWizardStatus,
  AuthWizardStepKind,
  RegistrationDecisionKind,
  TorrowAuth,
  type DeleteUserWizardResult,
} from "@torrow/sdk-auth";
import { requireNewTestSubaddressAccount, testUserRegistration } from "../../_shared/test-user.js";
import { decideRegistration, loginUntilDecision, wizardOptions } from "../../_shared/wizard-account.js";
import { codeForStep, throughJson, waitOut } from "../../_shared/wizard-host.js";

const USER_AGENT = "torrow-sdk-example/auth/wizard/register-and-delete";

async function main(): Promise<void> {
  const account = requireNewTestSubaddressAccount();
  const options = await wizardOptions(USER_AGENT);
  console.log(JSON.stringify({ step: "account", accountName: account.accountName }));

  // 1. Вход: код → шаг решения о регистрации.
  const login = TorrowAuth.createLoginWizard(options);
  const decision = await loginUntilDecision(login, account);
  console.log(
    JSON.stringify({
      step: "registrationRequired",
      status: decision.step.status,
      kind: "kind" in decision.step ? decision.step.kind : null,
    }),
  );
  if (
    decision.step.status !== AuthWizardStatus.InputRequired ||
    decision.step.kind !== AuthWizardStepKind.Registration
  ) {
    throw new Error("Нет шага Registration — учётная запись уже с пользователем?");
  }

  // 2. Регистрация решением Register: registerUser, новый токен и проверки — внутри мастера.
  const registered = await decideRegistration(login, decision, {
    kind: RegistrationDecisionKind.Register,
    input: testUserRegistration(account),
  });
  console.log(JSON.stringify({ step: "registered", status: registered.step.status, detail: registered.step.detail }));
  if (registered.step.status !== AuthWizardStatus.Completed || !registered.step.detail.registered) {
    throw new Error("Пользователь не зарегистрирован");
  }

  // 3. Удаление на клиенте сессии завершённого входа; мастер — новый на каждый шаг, как у хоста без сессии.
  const { session } = await login.openSession(throughJson(registered.state));
  const deleteUser = () => TorrowAuth.createDeleteUserWizard({ client: session.client });
  let result: DeleteUserWizardResult = await deleteUser().start();
  if (result.step.status !== AuthWizardStatus.InputRequired) {
    throw new Error(`Нет шага кода удаления: ${result.step.status}`);
  }

  // Заведомо неверный код: тот же шаг кода с lastError и остатком попыток.
  result = await deleteUser().next(throughJson(result.state), { code: "0".repeat(result.step.detail.codeLength ?? 6) });
  if (result.step.status !== AuthWizardStatus.InputRequired || result.step.detail.lastError === undefined) {
    throw new Error("Неверный код не дал шаг кода с lastError");
  }
  console.log(
    JSON.stringify({
      step: "wrongDeleteCode",
      lastError: result.step.detail.lastError,
      attemptsLeft: result.step.detail.attemptsLeft ?? null,
    }),
  );

  // 4. «Код не пришёл» — { resendCode: true }. Сервер шлёт код не чаще раза в 10 с, поэтому сразу после первого кода
  // мастер отвечает шагом Waiting: переждать retryAfterSeconds и вызвать next(state) без ввода — придёт новый код.
  result = await deleteUser().next(throughJson(result.state), { resendCode: true });
  console.log(JSON.stringify({ step: "resendCode", status: result.step.status }));
  while (result.step.status === AuthWizardStatus.Waiting) {
    await waitOut(result.step.detail);
    result = await deleteUser().next(throughJson(result.state));
  }
  if (result.step.status !== AuthWizardStatus.InputRequired) {
    throw new Error(`Повторная отправка не дала шаг кода: ${result.step.status}`);
  }

  // 5. Код из нового письма (ждать начинаем сразу после отправки: хелпер берёт письма после начала ожидания).
  result = await deleteUser().next(throughJson(result.state), { code: await codeForStep(result.step.detail) });
  console.log(JSON.stringify({ step: "deleted", status: result.step.status, detail: result.step.detail }));
  if (result.step.status !== AuthWizardStatus.Completed || result.step.detail.deletedCount < 1) {
    throw new Error("Пользователь не удалён");
  }

  console.log("auth/wizard/register-and-delete — OK");
}

main().catch((error: unknown) => {
  console.error("auth/wizard/register-and-delete — FAILED");
  console.error(error);
  process.exit(1);
});
