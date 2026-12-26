/**
 * Подтверждение адреса связи кодом: `client.contacts.sendCommunicationCode` → код из письма →
 * `client.contacts.verifyCommunicationCode`. Подтверждённый адрес становится способом доставки пользователя
 * (`client.user.notifications.listDeliveryWays`) — связи контактов с ним сохраняют отметку «подтверждён».
 *
 * Сервер привязывает сессию кода к пользователю и операции: код подтверждения связи не завершает другую операцию и
 * чужую сессию (`SESSION_NOT_FOUND`). Пример проверяет обычный путь: неверный код отклонён, верный — принят.
 *
 * 1. `account` — временный пользователь на новом подадресе A (вход с регистрацией);
 * 2. `codeSent` — код на новый подадрес C (4 цифры даже у письма);
 * 3. `wrongCode` — заведомо неверный код отклонён;
 * 4. `verified` — код из письма принят, C — среди способов доставки;
 * 5. `deleted` — пользователь удалён (подтверждённый способ доставки через API не удаляется — только с ним).
 *
 * Самодостаточный: на сервере ничего не остаётся. Env: **`TORROW_IMAP_*`** — коды на подадреса ящика.
 * Запуск: npx tsx --env-file=.env examples/node/item-contacts/contacts-communication-verify.ts
 */
import { AccountType, CommunicationType, TorrowSdkError } from "@torrow/sdk-client";
import {
  createDeleteUserGetCode,
  createLoginGetCode,
  loginTestAccount,
  logDeleteCodeSent,
  requireNewTestSubaddressAccount,
} from "../_shared/test-user.js";

const USER_AGENT = "torrow-sdk-example/item-contacts/contacts-communication-verify";

/** Длина кода подтверждения связи: сервер шлёт 4 цифры и по SMS, и в письме. */
const COMMUNICATION_CODE_LENGTH = 4;

main().catch((error: unknown) => {
  console.error("item-contacts/contacts-communication-verify — FAILED");
  console.error(error);
  process.exit(1);
});

async function main(): Promise<void> {
  const account = requireNewTestSubaddressAccount();
  const [local, domain] = account.accountName.split("@");
  const address = `${local}9@${domain}`;
  const { session } = await loginTestAccount(account, USER_AGENT, { register: true });
  console.log(JSON.stringify({ step: "account", accountName: account.accountName }));
  let deleted = false;
  try {
    // 1. Код на подтверждаемый адрес. Письмо ждём сразу: IMAP-хелпер берёт письма после начала ожидания.
    const sessionId = await session.client.contacts.sendCommunicationCode({
      value: address,
      type: CommunicationType.Email,
      language: "ru",
    });
    const target = { accountType: AccountType.Email, accountName: address } as const;
    const realCode = createLoginGetCode(target)({
      challenge: { sessionId, ...target, codeLength: COMMUNICATION_CODE_LENGTH, expiresAtMs: Date.now() + 600_000 },
    });
    console.log(JSON.stringify({ step: "codeSent", value: address, codeLength: COMMUNICATION_CODE_LENGTH }));

    // 2. Заведомо неверный код: отказ (фасад ошибки кода не уточняет — имя ошибки сервера в http).
    const wrong = await session.client.contacts.verifyCommunicationCode({ sessionId, code: "0000" }).then(
      (resp) => resp,
      (error: unknown) => error,
    );
    const wrongRejected = wrong instanceof TorrowSdkError || (wrong as { success?: boolean }).success === false;
    console.log(
      JSON.stringify({
        step: "wrongCode",
        rejected: wrongRejected,
        apiErrorName: wrong instanceof TorrowSdkError ? (wrong.http?.apiErrorName ?? null) : null,
      }),
    );
    if (!wrongRejected) {
      throw new Error("Неверный код подтверждения связи принят");
    }

    // 3. Код из письма: адрес подтверждён и стал способом доставки пользователя.
    const verified = await session.client.contacts.verifyCommunicationCode({ sessionId, code: await realCode });
    const ways = await session.client.user.notifications.listDeliveryWays();
    const listed = ways.some((way) => way.searchValue?.trim().toLowerCase() === address.toLowerCase());
    console.log(JSON.stringify({ step: "verified", success: verified.success ?? null, deliveryWayListed: listed }));
    if (!verified.success || !listed) {
      throw new Error("Адрес не подтверждён или не появился среди способов доставки");
    }
  } finally {
    // 4. Удаление пользователя убирает и подтверждённый способ доставки (код — на учётную запись A).
    const { deletedCount } = await session.deleteUser({
      onCodeSent: logDeleteCodeSent,
      getCode: createDeleteUserGetCode(),
    });
    deleted = deletedCount > 0;
    console.log(JSON.stringify({ step: "deleted", deletedCount }));
  }
  if (!deleted) {
    throw new Error("Пользователь не удалён");
  }
  console.log("item-contacts/contacts-communication-verify — OK");
}
