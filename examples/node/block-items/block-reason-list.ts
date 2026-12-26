/**
 * Справочник причин блокировки — **`client.reference.blockReasons.list`** / **`getById`**.
 *
 * **Права:** словарь и CRUD причин — для **администратора Torrow**; обычная сессия
 * получает отказ **`AccessDenied`** (HTTP 403; пример тогда завершается без ошибки).
 *
 * OpenAPI: **`GET /api/v1/blockreason/all`**, **`GET /api/v1/blockreason/{id}`**.
 * Block/unblock элементов: **`block-unblock.ts`** (тоже админские операции).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { TorrowSdkError, TorrowSdkErrorCategory } from "@torrow/sdk-client";

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/block-items-block-reason-list",
  });

  let list;
  try {
    list = await client.reference.blockReasons.list({ take: 50, skip: 0, includeDeleted: false });
  } catch (e: unknown) {
    if (e instanceof TorrowSdkError && e.category === TorrowSdkErrorCategory.AccessDenied) {
      console.log(
        "blockReasons.list: нет доступа — справочник причин доступен только администратору Torrow, не обычной сессии.",
      );

      return;
    }
    throw e;
  }

  console.log("block reasons count:", list.length);
  console.log(
    JSON.stringify(
      list.slice(0, 5).map((b) => ({
        id: b.id ?? null,
        defaultNameChars: b.defaultName?.length ?? 0,
        order: b.order ?? null,
      })),
    ),
  );

  const id = list.find((b) => b.id != null)?.id;
  if (id != null) {
    const one = await client.reference.blockReasons.get(id, { lng: "ru" });
    console.log(
      "by id:",
      JSON.stringify({
        id: one.id ?? null,
        defaultName: one.defaultName?.slice(0, 60) ?? null,
        order: one.order ?? null,
      }),
    );
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
