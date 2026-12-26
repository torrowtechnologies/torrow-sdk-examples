/**
 * Ключ API: создать — **`client.apiKeys.create`**, вызвать API этим ключом — **`new TorrowClient({ apiKey })`**,
 * удалить — **`client.apiKeys.delete`**.
 *
 * OpenAPI: **`POST /api/v1/apikeys`**, **`DELETE /api/v1/apikeys/{keyId}`**. Ключ уходит
 * `Authorization: Bearer tk_…` без обмена на токен и без refresh — путь интеграции без входа пользователя.
 * Секрет **`CreateApiKeyResponse.key`** выдаётся один раз при create; не логировать.
 * Read-only list: **`api-keys-list.ts`**.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { TorrowClient, type CreateApiKeyRequest } from "@torrow/sdk-client";

const body: CreateApiKeyRequest = {
  name: "SDK api-keys-create-delete",
  lifetimeDays: 1,
};

async function main(): Promise<void> {
  // Создаёт и удаляет ключ пользователь (сессия примеров).
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/api-keys-create-delete",
  });

  let keyId: string | undefined;
  try {
    const resp = await client.apiKeys.create(body);
    keyId = resp.apiKey?.keyId ?? undefined;
    if (!keyId || !resp.key) {
      throw new Error("create: в ответе нет apiKey.keyId или key");
    }

    // Только метаданные — не JSON.stringify(resp) / summarizeExampleResult(resp) (там секрет `key`)
    console.log(
      "create:",
      JSON.stringify({
        keyId,
        name: resp.apiKey?.name ?? null,
        creationTime: resp.apiKey?.creationTime ?? null,
        expiration: resp.apiKey?.expiration ?? null,
      }),
    );

    // Клиент интеграции: только ключ, без сессии и без входа пользователя.
    const integration = new TorrowClient({
      apiKey: resp.key,
      userAgent: "torrow-sdk-example/api-keys-create-delete/integration",
    });
    const profiles = await integration.user.profiles.list();
    console.log(JSON.stringify({ calledWithApiKey: "user.profiles.list", profileCount: profiles.length }));
    if (profiles.length === 0) {
      throw new Error("user.profiles.list по ключу вернул пустой список");
    }

    const list = await client.apiKeys.list();
    const found = list.some((k) => k.keyId === keyId);
    console.log(JSON.stringify({ listCount: list.length, createdKeyIdInList: found }));
    if (!found) {
      throw new Error(`list: созданный keyId ${keyId} не найден`);
    }

    await client.apiKeys.delete(keyId);
    keyId = undefined;
    console.log("delete: ok");
  } finally {
    if (keyId) {
      await client.apiKeys.delete(keyId);
      console.log("delete (finally cleanup): ok");
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
