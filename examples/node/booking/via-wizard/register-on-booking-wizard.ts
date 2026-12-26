/**
 * Регистрация «на лету» при записи мастерами: гость → `AuthRequired` → мастер входа с шагом `Registration` → запись.
 *
 * Тот же сценарий, что `register-on-booking.ts`, но без колбэков — как у хоста без сессии между вызовами (MCP,
 * агент): каждый шаг — данные, состояние мастера входа между вызовами проходит через JSON.
 *
 * Шаги:
 * 1. Владелец создаёт публичную услугу с обязательными полями клиента «ФИО» и подтверждаемым «Email».
 * 2. `guest` — гость (клиент без Bearer) выбирает мастера и время, вводит имя и email → `AuthRequired` с учётной
 *    записью `{ accountType: Email, accountName }`.
 * 3. `registered` — `TorrowAuth.createLoginWizard().start({ account: step.detail.account })` — учётная запись шага
 *    передаётся без преобразования → код из письма → шаг `Registration` (у новой учётной записи нет пользователя) →
 *    `Register` с `PersonalByServiceRegistration` → `Completed { registered: true }` → `openSession(state)`.
 * 4. `booked` — новый пользователь заканчивает запись через мастер (`bookViaWizard`).
 * 5. Очистка: владелец отменяет заказ и удаляет услугу; сессия пользователя закрывается, пользователь удаляется
 *    мастерами — «войти, чтобы удалить» (`cleanupWithWizards`).
 *
 * Если прогон прервался после шага 3, пользователя убирает `functional/decline-registration.ts` с
 * `TORROW_REGISTER_ACCOUNT_NAME=<email из лога>` и `TORROW_REGISTER_ACCOUNT_TYPE=Email`.
 *
 * Env: сессия владельца — как у остальных примеров (`openExampleAuthSession`); **`TORROW_IMAP_*`** — коды на
 * подадрес ящика `TORROW_IMAP_USER`.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/register-on-booking-wizard.ts
 */
import {
  AuthWizardStatus,
  AuthWizardStepKind,
  RegistrationDecisionKind,
  TorrowAuth,
  type TokenSession,
} from "@torrow/sdk-auth";
import { AccountType, ApplicationUsageType, PublicityType, TorrowClient } from "@torrow/sdk-client";
import { bookViaWizard } from "../../_shared/book-via-wizard.js";
import { createDemoService, deleteDemoService } from "../../_shared/demo-service.js";
import {
  guestUntilAuthRequired,
  REGISTER_ON_BOOKING_CLIENT_NAME,
  registerOnBookingPlan,
  registerOnBookingSpec,
} from "../../_shared/demo-service-specs/register-on-booking.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";
import { requireNewTestSubaddressAccount, testUserRegistration } from "../../_shared/test-user.js";
import {
  cleanupWithWizards,
  decideRegistration,
  loginUntilDecision,
  wizardOptions,
} from "../../_shared/wizard-account.js";
import { throughJson } from "../../_shared/wizard-host.js";

const USER_AGENT = "torrow-sdk-ts/examples/register-on-booking-wizard";

async function main(): Promise<void> {
  const { client: owner } = await openExampleAuthSession({ userAgent: USER_AGENT });
  const created = await createDemoService(owner, registerOnBookingSpec, { runId: String(Date.now()) });
  const email = requireNewTestSubaddressAccount();
  let registered = false;
  let clientSession: TokenSession | undefined;
  const caseIds: string[] = [];
  let primary: unknown;

  try {
    // 1. Гость должен видеть услугу без входа.
    await owner.services.updatePublicity(created.serviceId, PublicityType.PublicAvailable);

    // 2. Гость доходит до AuthRequired: услуга требует подтверждённый email клиента.
    const account = await guestUntilAuthRequired(new TorrowClient({}), created, email.accountName);
    if (account.accountType !== AccountType.Email || account.accountName !== email.accountName) {
      throw new Error("AuthRequired указывает не на email клиента");
    }

    // 3. Мастер входа учётной записью шага; у новой учётной записи нет пользователя — шаг Registration.
    const login = TorrowAuth.createLoginWizard(await wizardOptions(USER_AGENT));
    let result = await loginUntilDecision(login, account);
    if (result.step.status !== AuthWizardStatus.InputRequired || result.step.kind !== AuthWizardStepKind.Registration) {
      throw new Error(`Ожидался шаг Registration, получен ${result.step.status}`);
    }
    result = await decideRegistration(login, result, {
      kind: RegistrationDecisionKind.Register,
      input: testUserRegistration(
        account,
        ApplicationUsageType.PersonalByServiceRegistration,
        REGISTER_ON_BOOKING_CLIENT_NAME,
      ),
    });
    if (result.step.status !== AuthWizardStatus.Completed || !result.step.detail.registered) {
      throw new Error(`Регистрация не завершена: ${result.step.status}`);
    }
    registered = true;
    const { client, session } = await login.openSession(throughJson(result.state));
    clientSession = session;
    const profiles = await client.user.profiles.list();
    console.log(JSON.stringify({ step: "registered", status: session.status, profileCount: profiles.length }));
    if (profiles.length === 0) {
      throw new Error("У нового пользователя нет профилей");
    }

    // 4. Новый пользователь заканчивает запись: те же мастер и время, его имя и подтверждённый email.
    const booked = await bookViaWizard(client, created, registerOnBookingPlan(email.accountName));
    const caseId = booked.session.caseId;
    if (caseId) {
      caseIds.push(caseId);
    }
    console.log(JSON.stringify({ step: "booked", caseId: caseId ?? null }));
    if (!caseId) {
      throw new Error("Заказ не создан");
    }
  } catch (error) {
    primary = error;
  }

  // 5. Очистка: каждый шаг выполняется, даже если предыдущий упал, — зарегистрированный пользователь удаляется
  // всегда. Сбои шагов печатаются; ошибка очистки не скрывает первичную ошибку сценария.
  const cleanupFailures: string[] = [];
  const cleanup = async (label: string, run: () => Promise<unknown>): Promise<void> => {
    try {
      await run();
    } catch (error) {
      cleanupFailures.push(label);
      console.error(`Очистка: шаг «${label}» не выполнен:`, error instanceof Error ? error.message : String(error));
    }
  };
  const session = clientSession;
  if (session) {
    // Сессия пользователя больше не нужна: logout отзывает её refresh.
    await cleanup("logout", () => session.logout());
  }
  await cleanup("service", () => deleteDemoService(owner, created, { caseIds }));
  if (registered) {
    // Пользователь — мастерами входа и удаления.
    await cleanup("user", async () => {
      const deletedCount = await cleanupWithWizards(email, USER_AGENT);
      console.log(JSON.stringify({ step: "clientDeleted", deletedCount, accountName: email.accountName }));
    });
  }
  if (primary !== undefined) {
    throw primary;
  }
  if (cleanupFailures.length > 0) {
    throw new Error(`Очистка не завершена: ${cleanupFailures.join(", ")}`);
  }

  // Последняя строка: все шаги и очистка пройдены.
  console.log("register-on-booking-wizard — OK");
}

main().catch((error: unknown) => {
  console.error("register-on-booking-wizard — FAILED");
  console.error(error);
  process.exit(1);
});
