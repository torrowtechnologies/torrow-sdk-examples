/**
 * Регистрация «на лету» при записи на услугу: гость → `AuthRequired` → вход с **`onRegistrationRequired`** → запись.
 *
 * Сценарий приложения Torrow для клиента без учётной записи: услуга требует подтверждённый email клиента
 * (`VerifiedMainEmail`). Гость проходит мастер записи без входа и на шаге клиента получает
 * `BookingWizardStatus.AuthRequired` с этим email. Хост входит им по коду; у новой учётной записи нет пользователя,
 * и колбэк сразу, без экранов регистрации, регистрирует его с `ApplicationUsageType.PersonalByServiceRegistration`
 * (имя — из данных записи). Новый пользователь заканчивает запись.
 *
 * Шаги:
 * 1. Владелец создаёт публичную услугу с обязательными полями клиента «ФИО» и подтверждаемым «Email».
 * 2. Гость (клиент без Bearer) выбирает мастера и время, вводит имя и email → `AuthRequired`.
 * 3. Вход этим email (код из IMAP-ящика примеров) с колбэком регистрации → статус `Authenticated`.
 * 4. Новый пользователь записывается через мастер (`bookViaWizard`).
 * 5. Очистка: владелец отменяет заказ и удаляет услугу; новый пользователь удаляется (`session.deleteUser`).
 *
 * Тот же сценарий без колбэков — мастером входа, как у хоста без сессии (MCP, агент): `register-on-booking-wizard.ts`.
 *
 * Если прогон прервался после шага 3, пользователя убирает `functional/decline-registration.ts` с
 * `TORROW_REGISTER_ACCOUNT_NAME=<email из лога>` и `TORROW_REGISTER_ACCOUNT_TYPE=Email`.
 *
 * Env: сессия владельца — как у остальных примеров (`openExampleAuthSession`); **`TORROW_IMAP_*`** — коды на
 * подадрес ящика `TORROW_IMAP_USER`.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/register-on-booking.ts
 */
import {
  MemoryTokenStorage,
  RegistrationDecisionKind,
  TokenSessionStatus,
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
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { readAppCredentialsFromEnv } from "../../_shared/session-env.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";
import {
  createDeleteUserGetCode,
  createLoginGetCode,
  logDeleteCodeSent,
  requireNewTestSubaddressAccount,
  testUserRegistration,
  withCodeRequestBackoff,
} from "../../_shared/test-user.js";

async function main(): Promise<void> {
  const { client: owner } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/register-on-booking" });
  const created = await createDemoService(owner, registerOnBookingSpec, { runId: String(Date.now()) });
  const email = requireNewTestSubaddressAccount();
  let clientSession: TokenSession | undefined;
  const caseIds: string[] = [];
  let primary: unknown;

  try {
    // 1. Гость должен видеть услугу без входа.
    await owner.services.updatePublicity(created.serviceId, PublicityType.PublicAvailable);

    // 2. Гость: мастер → время → сведения клиента; на подтверждаемом email мастер просит вход.
    const account = await guestUntilAuthRequired(new TorrowClient({}), created, email.accountName);
    if (account.accountType !== AccountType.Email || account.accountName !== email.accountName) {
      throw new Error("AuthRequired указывает не на email клиента");
    }

    // 3. Вход учётной записью из AuthRequired — без преобразования. Учётная запись новая → колбэк регистрирует.
    let callbackCalls = 0;
    const { client, session } = await TorrowAuth.loginWithOtp({
      userAgent: "torrow-sdk-ts/examples/register-on-booking",
      appCredentials: readAppCredentialsFromEnv(),
      tokenStorage: new MemoryTokenStorage(),
      deviceInfo: await readDeviceInfoFromEnv(),
      account,
      onCodeSent: () => undefined,
      getCode: createLoginGetCode(email),
      onRegistrationRequired: () => {
        callbackCalls += 1;

        return {
          kind: RegistrationDecisionKind.Register,
          input: testUserRegistration(
            email,
            ApplicationUsageType.PersonalByServiceRegistration,
            REGISTER_ON_BOOKING_CLIENT_NAME,
          ),
        };
      },
    });
    clientSession = session;
    const profiles = await client.user.profiles.list();
    console.log(
      JSON.stringify({ step: "registered", callbackCalls, status: session.status, profileCount: profiles.length }),
    );
    if (callbackCalls !== 1 || session.status !== TokenSessionStatus.Authenticated || profiles.length === 0) {
      throw new Error("Клиент не зарегистрирован при входе");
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

  // 5. Очистка: заказ и услуга — владельцем; новый пользователь — сам себя (со всеми учётными записями). Каждый шаг
  // выполняется, даже если предыдущий упал, — пользователь удаляется всегда. Сбои шагов печатаются; ошибка очистки
  // не скрывает первичную ошибку сценария.
  const cleanupFailures: string[] = [];
  const cleanup = async (label: string, run: () => Promise<unknown>): Promise<void> => {
    try {
      await run();
    } catch (error) {
      cleanupFailures.push(label);
      console.error(`Очистка: шаг «${label}» не выполнен:`, error instanceof Error ? error.message : String(error));
    }
  };
  await cleanup("service", () => deleteDemoService(owner, created, { caseIds }));
  const session = clientSession;
  if (session?.status === TokenSessionStatus.Authenticated) {
    await cleanup("user", async () => {
      const { deletedCount } = await withCodeRequestBackoff(() =>
        session.deleteUser({ onCodeSent: logDeleteCodeSent, getCode: createDeleteUserGetCode() }),
      );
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
  console.log("register-on-booking — OK");
}

main().catch((error: unknown) => {
  console.error("register-on-booking — FAILED");
  console.error(error);
  process.exit(1);
});
