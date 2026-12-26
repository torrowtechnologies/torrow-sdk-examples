/**
 * Рекомендации рядом с точкой — **`client.search.advisedItems`**.
 *
 * OpenAPI: **`GET /api/v1/search/adviseditems`** (`type`, `longitude`, `latitude`,
 * `language`, `take`, `skip`).
 *
 * Сценарий: `type: NearLocation` + координаты центра Санкт-Петербурга → краткий sample.
 *
 * Требует аутентифицированную сессию.
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { AdvisedItemType } from "@torrow/sdk-client";

/** Центр СПб (примерно Дворцовая площадь) — WGS84. */
const SPB_LATITUDE = 59.9386;
const SPB_LONGITUDE = 30.3141;

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP; опциональны, если в файле уже есть access
  // - FileTokenStorage + deviceId/deviceType; connect → refresh или OTP (IMAP/stdin)
  // - готовый client: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/78-search-advised-items",
  });

  // GET /api/v1/search/adviseditems — NearLocation вокруг точки (СПб)
  const items = await client.search.advisedItems({
    type: AdvisedItemType.NearLocation,
    latitude: SPB_LATITUDE,
    longitude: SPB_LONGITUDE,
    language: "ru",
    take: 10,
    skip: 0,
  });

  console.log(
    "advisedItems (NearLocation, Spb):",
    JSON.stringify({
      latitude: SPB_LATITUDE,
      longitude: SPB_LONGITUDE,
      count: items.length,
      sample: items.slice(0, 5).map((item) => summarizeExampleResult(item)),
    }),
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
