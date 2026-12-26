/**
 * Счётчик пользователей — `client.user.count`.
 *
 * OpenAPI: `GET /api/v1/user/count`.
 * Публичный endpoint: доступен **без аутентификации** (клиент без `getAccessToken` /
 * без Bearer). Гостевой клиент: `new TorrowClient({ … })`.
 *
 * Auth/сессия не нужны.
 */
import { TorrowClient } from "@torrow/sdk-client";

async function main(): Promise<void> {
  // Клиент без Authorization (публичный GET).
  const client = new TorrowClient({
    userAgent: "torrow-sdk-example/user-count",
  });

  // 1. Число пользователей — анонимно, без Bearer.
  const n = await client.user.count();
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) {
    throw new Error(`user.count: ожидалось неотрицательное число, получено ${String(n)}`);
  }
  console.log(JSON.stringify({ count: n, auth: "none" }));
  console.log("user-count: OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
