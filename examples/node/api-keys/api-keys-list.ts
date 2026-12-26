/**
 * Список API-ключей — **`client.apiKeys.list`**.
 *
 * OpenAPI: **`GET /api/v1/apikeys`**. Мутации create/delete — **`api-keys-create-delete.ts`**
 * (секрет `CreateApiKeyResponse.key` там не логируется).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/api-keys-list",
  });

  const list = await client.apiKeys.list();
  console.log("api keys count:", list.length);
  console.log(
    JSON.stringify(
      list.slice(0, 10).map((k) => ({
        keyId: k.keyId ?? null,
        name: k.name ?? null,
        creationTime: k.creationTime ?? null,
        expiration: k.expiration ?? null,
      })),
    ),
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
