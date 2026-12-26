/**
 * Отказ от регистрации с выходом **объектами SDK по шагам**.
 *
 * Матрица сценариев (`examples/node/auth/README.md`): тот же сценарий есть в `raw/`, `functional/`, `wizard/`.
 * 1. `account` — новый подадрес IMAP-ящика примеров;
 * 2. `registrationRequired` — вход по шагам (`createLoginFlow` → `fromTokens`): `session.status`
 *    `RegistrationRequired`;
 * 3. `declined` — приложение решает не регистрировать (свой код отказа): `registerUser` не вызывается;
 * 4. `loggedOut` — `session.logout()`: статус `Unauthenticated`, хранилище пусто;
 * 5. `cleanup` — учётная запись без пользователя осталась на сервере (её создал вход по коду). Общий хелпер входит
 *    снова, регистрирует и удаляет пользователя — учётная запись уходит вместе с ним. Это обвязка очистки, а не
 *    часть сравниваемой оболочки.
 *
 * Самодостаточный. Env: **`TORROW_IMAP_*`** — коды на подадрес ящика.
 * Запуск: npx tsx --env-file=.env examples/node/auth/object/decline-registration.ts
 */
import { TokenSessionStatus, type TokenSession } from "@torrow/sdk-auth";
import { objectLoginByCode } from "../../_shared/object-auth.js";
import { cleanupTestAccount, requireNewTestSubaddressAccount } from "../../_shared/test-user.js";

const USER_AGENT = "torrow-sdk-example/auth/object/decline-registration";

/** Код отказа в словаре приложения: например, пользователь не принял условия. */
const DECLINE_CODE = "terms-not-accepted";

/** Текущий статус сессии; через функцию, чтобы проверка выше не сужала тип для следующих шагов. */
function currentStatus(session: TokenSession): TokenSessionStatus {
  return session.status;
}

async function main(): Promise<void> {
  const account = requireNewTestSubaddressAccount();
  console.log(JSON.stringify({ step: "account", accountName: account.accountName }));

  // 1. Вход по шагам: у новой учётной записи нет пользователя.
  const { session } = await objectLoginByCode(account, USER_AGENT);
  const statusAtLogin = currentStatus(session);
  console.log(JSON.stringify({ step: "registrationRequired", status: statusAtLogin }));
  if (statusAtLogin !== TokenSessionStatus.RegistrationRequired) {
    throw new Error("Учётная запись уже с пользователем — нужен новый адрес");
  }

  // 2. Решение приложения — не регистрировать: просто не вызывать session.registerUser.
  console.log(JSON.stringify({ step: "declined", declineCode: DECLINE_CODE }));

  // 3. Выход: сессия отзывает refresh и очищает хранилище.
  await session.logout();
  const stored = await session.tokenStorage.load();
  const storageEmpty = !stored.accessToken && !stored.refreshToken;
  const statusAfterLogout = currentStatus(session);
  console.log(JSON.stringify({ step: "loggedOut", status: statusAfterLogout, storageEmpty }));
  if (statusAfterLogout !== TokenSessionStatus.Unauthenticated || !storageEmpty) {
    throw new Error("Сессия не закрыта");
  }

  // 4. Очистка учётной записи без пользователя.
  const deletedCount = await cleanupTestAccount(account, USER_AGENT);
  console.log(JSON.stringify({ step: "cleanup", deletedCount }));
  if (deletedCount < 1) {
    throw new Error("Очистка не удалила пользователя");
  }

  console.log("auth/object/decline-registration — OK");
}

main().catch((error: unknown) => {
  console.error("auth/object/decline-registration — FAILED");
  console.error(error);
  process.exit(1);
});
