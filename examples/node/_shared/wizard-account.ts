/**
 * Цепочки мастеров для тестовой учётной записи (`examples/node/auth/wizard/`): вход с решением о регистрации и
 * удаление пользователя на клиенте хоста — то, что MCP-сервер делает между вызовами агента.
 */
import {
  AuthWizardStatus,
  AuthWizardStepKind,
  RegistrationDecisionKind,
  TorrowAuth,
  type AuthAccount,
  type DeleteUserWizardResult,
  type LoginWizard,
  type LoginWizardResult,
  type RegistrationDecision,
} from "@torrow/sdk-auth";
import type { TorrowClient } from "@torrow/sdk-client";
import { readDeviceInfoFromEnv } from "./device-info-from-env.js";
import { readAppCredentialsFromEnv } from "./session-env.js";
import { testUserRegistration } from "./test-user.js";
import { codeForStep, throughJson, waitOut } from "./wizard-host.js";

/** Опции мастеров примеров. */
export async function wizardOptions(userAgent: string) {
  return { userAgent, appCredentials: readAppCredentialsFromEnv(), deviceInfo: await readDeviceInfoFromEnv() };
}

/**
 * Провести мастер входа до шага `Registration`, `Completed` или `Failed`: коды — из почты/stdin, ожидание —
 * пережидается. Возвращает последний результат.
 */
export async function loginUntilDecision(login: LoginWizard, account: AuthAccount): Promise<LoginWizardResult> {
  let result = await login.start({ account });
  for (;;) {
    const step = result.step;
    if (step.status === AuthWizardStatus.Waiting) {
      await waitOut(step.detail);
      result = await login.next(throughJson(result.state));
    } else if (step.status === AuthWizardStatus.InputRequired && step.kind === AuthWizardStepKind.LoginCode) {
      result = await login.next(throughJson(result.state), { code: await codeForStep(step.detail) });
    } else {
      return result;
    }
  }
}

/** Ответить на шаг `Registration` решением и вернуть итог (`Completed` / `Failed`). */
export function decideRegistration(
  login: LoginWizard,
  result: LoginWizardResult,
  registration: RegistrationDecision,
): Promise<LoginWizardResult> {
  return login.next(throughJson(result.state), { registration });
}

/**
 * Провести мастер удаления на клиенте хоста до `Completed` / `Failed`; коды — из почты/stdin. Мастер создаётся на
 * каждый шаг, состояние идёт через JSON — как у хоста без сессии между вызовами.
 */
export async function deleteUserWithClient(client: TorrowClient): Promise<DeleteUserWizardResult> {
  const deleteUser = () => TorrowAuth.createDeleteUserWizard({ client });
  let result = await deleteUser().start();
  for (;;) {
    const step = result.step;
    if (step.status === AuthWizardStatus.Waiting) {
      await waitOut(step.detail);
      result = await deleteUser().next(throughJson(result.state));
    } else if (step.status === AuthWizardStatus.InputRequired) {
      result = await deleteUser().next(throughJson(result.state), { code: await codeForStep(step.detail) });
    } else {
      return result;
    }
  }
}

/**
 * Очистка мастерами: вход той же учётной записью (повторный код сразу после первого — живой шаг `Waiting` по лимиту
 * отправки), регистрация, удаление на клиенте сессии завершённого входа. Возвращает `deletedCount`.
 */
export async function cleanupWithWizards(account: AuthAccount, userAgent: string): Promise<number> {
  const login = TorrowAuth.createLoginWizard(await wizardOptions(userAgent));
  let result = await loginUntilDecision(login, account);
  if (result.step.status === AuthWizardStatus.InputRequired && result.step.kind === AuthWizardStepKind.Registration) {
    result = await decideRegistration(login, result, {
      kind: RegistrationDecisionKind.Register,
      input: testUserRegistration(account),
    });
  }
  if (result.step.status !== AuthWizardStatus.Completed) {
    throw new Error(`Очистка: вход не завершён (${result.step.status})`);
  }
  const { session } = await login.openSession(throughJson(result.state));
  const deleted = await deleteUserWithClient(session.client);
  if (deleted.step.status !== AuthWizardStatus.Completed) {
    throw new Error(`Очистка: удаление не завершено (${deleted.step.status})`);
  }

  return deleted.step.detail.deletedCount;
}
