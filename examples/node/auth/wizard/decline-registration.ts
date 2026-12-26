/**
 * Отказ от регистрации с выходом **мастером входа**.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий есть в `raw/`, `object/`, `functional/`.
 * 1. `account` — новый подадрес IMAP-ящика примеров;
 * 2. `registrationRequired` — код → шаг `Registration`;
 * 3. `declined` — `next(state, { registration: Decline })` → `Failed` / `RegistrationDeclined` с кодом приложения;
 * 4. `loggedOut` — мастер сам отозвал refresh: в состоянии больше нет токенов;
 * 5. `cleanup` — учётная запись без пользователя осталась на сервере. Очистка идёт самими мастерами: вход той же
 *    учётной записью сразу после первого упирается в лимит отправки кода (~30 с) — пример проходит шаг `Waiting`
 *    по-настоящему, затем регистрация и удаление по токенам.
 *
 * Самодостаточный. Env: **`TORROW_IMAP_*`** — коды на подадрес ящика.
 * Запуск: npx tsx --env-file=.env examples/node/auth/wizard/decline-registration.ts
 */
import {
  AuthWizardFailReason,
  AuthWizardStatus,
  AuthWizardStepKind,
  RegistrationDecisionKind,
  TorrowAuth,
} from "@torrow/sdk-auth";
import { requireNewTestSubaddressAccount } from "../../_shared/test-user.js";
import {
  cleanupWithWizards,
  decideRegistration,
  loginUntilDecision,
  wizardOptions,
} from "../../_shared/wizard-account.js";
import { throughJson } from "../../_shared/wizard-host.js";

const USER_AGENT = "torrow-sdk-example/auth/wizard/decline-registration";

/** Код отказа в словаре приложения: например, пользователь не принял условия. */
const DECLINE_CODE = "terms-not-accepted";

async function main(): Promise<void> {
  const account = requireNewTestSubaddressAccount();
  console.log(JSON.stringify({ step: "account", accountName: account.accountName }));

  // 1. Вход: код → шаг решения о регистрации.
  const login = TorrowAuth.createLoginWizard(await wizardOptions(USER_AGENT));
  const decision = await loginUntilDecision(login, account);
  console.log(JSON.stringify({ step: "registrationRequired", status: decision.step.status }));
  if (
    decision.step.status !== AuthWizardStatus.InputRequired ||
    decision.step.kind !== AuthWizardStepKind.Registration
  ) {
    throw new Error("Нет шага Registration — учётная запись уже с пользователем?");
  }

  // 2. Отказ: мастер отзывает refresh и завершает процесс.
  const declined = await decideRegistration(login, decision, {
    kind: RegistrationDecisionKind.Decline,
    declineCode: DECLINE_CODE,
  });
  console.log(JSON.stringify({ step: "declined", status: declined.step.status, detail: declined.step.detail }));
  if (
    declined.step.status !== AuthWizardStatus.Failed ||
    declined.step.detail.reason !== AuthWizardFailReason.RegistrationDeclined ||
    declined.step.detail.declineCode !== DECLINE_CODE
  ) {
    throw new Error("Отказ не дал Failed / RegistrationDeclined с кодом приложения");
  }

  // 3. Выход: токенов в состоянии больше нет — refresh отозван мастером.
  const tokensLeft = throughJson(declined.state).tokens !== undefined;
  console.log(JSON.stringify({ step: "loggedOut", tokensLeft }));
  if (tokensLeft) {
    throw new Error("В состоянии после отказа остались токены");
  }

  // 4. Очистка мастерами (живой шаг Waiting по лимиту отправки кода).
  const deletedCount = await cleanupWithWizards(account, USER_AGENT);
  console.log(JSON.stringify({ step: "cleanup", deletedCount }));
  if (deletedCount < 1) {
    throw new Error("Очистка не удалила пользователя");
  }

  console.log("auth/wizard/decline-registration — OK");
}

main().catch((error: unknown) => {
  console.error("auth/wizard/decline-registration — FAILED");
  console.error(error);
  process.exit(1);
});
