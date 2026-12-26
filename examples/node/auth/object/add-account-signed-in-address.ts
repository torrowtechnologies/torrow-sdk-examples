/**
 * Привязка адреса, по которому уже **вошли без регистрации** (учётная запись без пользователя). Сервер разрешает её:
 * учётная запись получает пользователя, а все прежние входы по этому адресу отзываются — их refresh больше не работает
 * (иначе прежний владелец адреса получил бы доступ к пользователю).
 *
 * 1. `account` — временный пользователь на новом подадресе A;
 * 2. `orphanSignedIn` — вход новым подадресом C без регистрации: сессия C в статусе `RegistrationRequired`;
 * 3. `orphanLinked` — пользователь A добавляет C (`session.addAccount`, код на C);
 * 4. `orphanRefreshRejected` — refresh прежней сессии C отклонён, сессия стирает токены (`Unauthenticated`);
 * 5. `deleted` — удаление пользователя (вместе с A и C).
 *
 * Самодостаточный: на сервере ничего не остаётся. Env: **`TORROW_IMAP_*`** — коды на подадреса ящика.
 * Запуск: npx tsx --env-file=.env examples/node/auth/object/add-account-signed-in-address.ts
 */
import { LoginFlowStatus, TorrowAuth, TokenSessionStatus } from "@torrow/sdk-auth";
import { TorrowSdkError } from "@torrow/sdk-client";
import {
  createDeleteUserGetCode,
  createLoginGetCode,
  loginTestAccount,
  logDeleteCodeSent,
  requireNewTestSubaddressAccounts,
  testAuthOptions,
} from "../../_shared/test-user.js";

const USER_AGENT = "torrow-sdk-example/auth/object/add-account-signed-in-address";

async function main(): Promise<void> {
  const [a, c] = requireNewTestSubaddressAccounts(2);

  // 1. Временный пользователь: вход адресом A с регистрацией.
  const { session } = await loginTestAccount(a!, USER_AGENT, { register: true });
  console.log(JSON.stringify({ step: "account", accountName: a!.accountName }));
  try {
    // 2. Вход адресом C по шагам без регистрации. Вход и его сессия — с одними опциями (тем же устройством):
    // refresh-токен привязан к deviceId входа.
    const optionsC = await testAuthOptions(USER_AGENT);
    const loginC = TorrowAuth.createLoginFlow(optionsC);
    const challengeC = await loginC.start({ account: c! });
    const signedInC = await loginC.complete({
      challenge: challengeC,
      code: await createLoginGetCode(c!)({ challenge: challengeC }),
    });
    if (signedInC.status !== LoginFlowStatus.Completed) {
      throw new Error("Вход адресом C не завершён");
    }
    const { session: sessionC } = await TorrowAuth.fromTokens({ ...optionsC, tokens: signedInC.tokens });
    console.log(JSON.stringify({ step: "orphanSignedIn", status: sessionC.status }));

    // 3. Пользователь A добавляет C: сервер назначает учётной записи пользователя и отзывает прежние входы по C.
    await session.addAccount({
      account: c!,
      onCodeSent: () => undefined,
      getCode: ({ challenge }) => createLoginGetCode(c!)({ challenge }),
    });
    console.log(JSON.stringify({ step: "orphanLinked", accountName: c!.accountName }));

    // 4. Прежняя сессия C: refresh отклонён (TOKEN_REQUEST_VALIDATION_ERROR), сессия стирает токены.
    const refreshC = await sessionC.refresh().catch((error) => error);
    const statusC: TokenSessionStatus = sessionC.status;
    console.log(
      JSON.stringify({
        step: "orphanRefreshRejected",
        status: statusC,
        apiErrorName: refreshC instanceof TorrowSdkError ? (refreshC.http?.apiErrorName ?? null) : null,
      }),
    );
    if (!(refreshC instanceof TorrowSdkError) || statusC !== TokenSessionStatus.Unauthenticated) {
      throw new Error("Прежний вход по C не отозван");
    }
  } finally {
    // 5. Удаление пользователя (код — на одну из его учётных записей).
    const { deletedCount } = await session.deleteUser({
      onCodeSent: logDeleteCodeSent,
      getCode: createDeleteUserGetCode(),
    });
    console.log(JSON.stringify({ step: "deleted", deletedCount }));
  }

  console.log("auth/object/add-account-signed-in-address — OK");
}

main().catch((error: unknown) => {
  console.error("auth/object/add-account-signed-in-address — FAILED");
  console.error(error);
  process.exit(1);
});
