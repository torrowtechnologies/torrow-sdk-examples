/**
 * **Очистка после `object/register-user.ts`:** удаление тестового пользователя одним вызовом — **`session.deleteUser`**.
 *
 * Порядок: сессия из файла примера регистрации → проверка, что это тестовая учётная запись → `deleteUser`: сервер
 * шлёт код на телефон пользователя (без телефона — на email) → код из IMAP или stdin (неверный код спрашивается
 * снова, пока есть попытки) → удаление. Сервер удаляет **все** учётные записи пользователя и самого пользователя;
 * отменить нельзя. После удаления сессия закрыта, токены и файл сессии очищены.
 *
 * Подтверждение намерения («Вы уверены?») в SDK нет — это шаг приложения. Здесь его роль играет защита от удаления
 * не того пользователя: каждая учётная запись должна быть тестовой — подадрес `TORROW_IMAP_USER` вида
 * `local+sdkreg<цифры>@domain` или точно `TORROW_REGISTER_ACCOUNT_NAME`. Иначе пример завершается до отправки кода.
 *
 * Env:
 * - **`TORROW_REGISTER_TOKEN_FILE`** — файл сессии примера регистрации (по умолчанию
 *   `examples/.torrow-register-session.json`); без живой сессии — сначала войти этой учётной записью
 *   (см. `examples/node/auth/README.md` §«Регистрация и очистка»);
 * - **`TORROW_IMAP_*`** — код из почты; без IMAP или для телефона код вводится в stdin;
 * - **`TORROW_REGISTER_ACCOUNT_NAME`** — тестовая учётная запись, если она не подадрес IMAP-ящика.
 *
 * Лимит сервера: не больше 10 кодов удаления за сутки и не чаще раза в 10 секунд.
 */
import { rm } from "node:fs/promises";
import { TorrowAuth, TokenSessionStatus } from "@torrow/sdk-auth";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { readAppCredentialsFromEnv, readRegisterTokenFilePathFromEnv } from "../../_shared/session-env.js";
import { createDeleteUserGetCode, isTestAccount, logDeleteCodeSent } from "../../_shared/test-user.js";

async function main(): Promise<void> {
  const tokenStorage = new FileTokenStorage(readRegisterTokenFilePathFromEnv());
  const deviceInfo = await readDeviceInfoFromEnv(tokenStorage);

  // 1. Сессия тестового пользователя из файла примера регистрации (connect при необходимости делает refresh).
  const { client, session } = await TorrowAuth.connect({
    userAgent: "torrow-sdk-example/functional/delete-registered-user",
    appCredentials: readAppCredentialsFromEnv(),
    tokenStorage,
    deviceInfo,
  });
  const startStatus = session.status;
  if (startStatus === TokenSessionStatus.Unauthenticated || startStatus === TokenSessionStatus.Expired) {
    console.error(`Нет живой сессии в ${tokenStorage.filePath}: сначала войди тестовой учётной записью.`);
    process.exit(1);
  }
  if (startStatus === TokenSessionStatus.RegistrationRequired) {
    // Учётная запись без пользователя: удалить её напрямую нельзя — сначала регистрация (object/register-user.ts).
    console.log(JSON.stringify({ step: "status", status: startStatus, note: "пользователя нет — удалять нечего" }));

    return;
  }

  // 2. Защита: все учётные записи пользователя — тестовые. Иначе не трогаем.
  const accounts = await client.user.accounts.list();
  console.log(JSON.stringify({ step: "accounts", accounts: accounts.map((a) => ({ type: a.type, name: a.name })) }));
  if (accounts.length === 0 || !accounts.every(isTestAccount)) {
    console.error("Сессия принадлежит не тестовому пользователю — удаление отменено.");
    process.exit(1);
  }

  // 3. Удаление одним вызовом: код → подтверждение → локальный выход.
  const { deletedCount } = await session.deleteUser({
    onCodeSent: logDeleteCodeSent,
    getCode: createDeleteUserGetCode(),
  });

  // 4. Хранилище уже очищено SDK; файл с идентификатором устройства больше не нужен.
  await rm(tokenStorage.filePath, { force: true });
  const status = session.status;
  console.log(JSON.stringify({ step: "deleted", deletedCount, status, removedTokenFile: tokenStorage.filePath }));
  if (deletedCount < 1 || status !== TokenSessionStatus.Unauthenticated) {
    throw new Error("Пользователь не удалён или сессия не закрыта");
  }

  console.log("functional/delete-registered-user — OK");
}

main().catch((e: unknown) => {
  console.error("functional/delete-registered-user — FAILED");
  console.error(e);
  process.exit(1);
});
