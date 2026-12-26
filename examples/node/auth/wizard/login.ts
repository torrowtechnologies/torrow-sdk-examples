/**
 * Вход существующего пользователя **мастером входа**: `TorrowAuth.createLoginWizard` → `start` / `next`.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий есть в `raw/`, `object/`, `functional/`.
 * Для хоста без сессии между вызовами (MCP, агент): между шагами хост хранит только состояние (JSON, секрет), шаг —
 * данные без секретов, которые можно отдать агенту.
 * 1. `account` — учётная запись из env;
 * 2. `loggedIn` — `start` → шаг `LoginCode` (в логе `codeSent`: `nextSendAt` — когда хост может предложить
 *    «отправить код снова», `null`, если сервер срок не сообщил) → `next(state, { code })` → `Completed` →
 *    `openSession(state)` → `session.status` `Authenticated`, `profiles.list` не пуст;
 * 3. `loggedOut` — `session.logout()`: статус `Unauthenticated`.
 *
 * Ничего не создаёт. Env: **`TORROW_AUTH_ACCOUNT_NAME`**, **`TORROW_AUTH_ACCOUNT_TYPE`**; код — из IMAP-ящика
 * примеров (`TORROW_IMAP_*`, если адрес — ящик примеров) или stdin.
 * Запуск: npx tsx --env-file=.env examples/node/auth/wizard/login.ts
 */
import {
  AuthWizardStatus,
  AuthWizardStepKind,
  TokenSessionStatus,
  TorrowAuth,
  type LoginWizardResult,
  type TokenSession,
} from "@torrow/sdk-auth";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { readAppCredentialsFromEnv } from "../../_shared/session-env.js";
import { readTorrowAuthAccountFromEnv } from "../../_shared/session-otp-sendcode.js";
import { codeForStep, throughJson, waitOut } from "../../_shared/wizard-host.js";

const USER_AGENT = "torrow-sdk-example/auth/wizard/login";

/** Текущий статус сессии; через функцию, чтобы проверка выше не сужала тип для следующих шагов. */
function currentStatus(session: TokenSession): TokenSessionStatus {
  return session.status;
}

async function main(): Promise<void> {
  const account = readTorrowAuthAccountFromEnv();
  const login = TorrowAuth.createLoginWizard({
    userAgent: USER_AGENT,
    appCredentials: readAppCredentialsFromEnv(),
    deviceInfo: await readDeviceInfoFromEnv(),
  });
  console.log(JSON.stringify({ step: "account", accountType: account.accountType, accountName: account.accountName }));

  // Цикл хоста: шаг → ответ пользователя → next. Состояние между вызовами — через JSON.
  let result: LoginWizardResult = await login.start({ account });
  while (result.step.status !== AuthWizardStatus.Completed && result.step.status !== AuthWizardStatus.Failed) {
    const state = throughJson(result.state);
    const step = result.step;
    if (step.status === AuthWizardStatus.Waiting) {
      await waitOut(step.detail);
      result = await login.next(state);
    } else if (step.kind === AuthWizardStepKind.LoginCode) {
      result = await login.next(state, { code: await codeForStep(step.detail) });
    } else {
      throw new Error("У учётной записи нет пользователя — нужен существующий пользователь");
    }
  }
  if (result.step.status !== AuthWizardStatus.Completed) {
    throw new Error(`Вход не удался: ${result.step.detail.reason}`);
  }

  // Завершённый вход → сессия для работы с элементами; токены переходят во владение сессии.
  const { client, session } = await login.openSession(throughJson(result.state));
  const profiles = await client.user.profiles.list();
  const statusAtLogin = currentStatus(session);
  console.log(JSON.stringify({ step: "loggedIn", status: statusAtLogin, profileCount: profiles.length }));
  if (statusAtLogin !== TokenSessionStatus.Authenticated || profiles.length === 0) {
    throw new Error("Сессия не Authenticated или у пользователя нет профилей");
  }

  // Выход: токены у сессии — её logout отзывает refresh.
  await session.logout();
  const statusAfterLogout = currentStatus(session);
  console.log(JSON.stringify({ step: "loggedOut", status: statusAfterLogout }));
  if (statusAfterLogout !== TokenSessionStatus.Unauthenticated) {
    throw new Error("Сессия не закрыта");
  }

  console.log("auth/wizard/login — OK");
}

main().catch((error: unknown) => {
  console.error("auth/wizard/login — FAILED");
  console.error(error);
  process.exit(1);
});
