/**
 * Дефолтные способы уведомлений — `client.user.notifications.listDefaultWays`.
 *
 * OpenAPI: `GET /api/v1/user/defaultnotificationways`.
 *
 * Сценарий: прочитать список `NotificationWay` (deliveryStrategy / deliveryWayList /
 * notificationTypeList) — без mutate.
 *
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/user-default-notification-ways",
  });

  // 1. Дефолтные каналы/правила уведомлений пользователя.
  const ways = await client.user.notifications.listDefaultWays();
  console.log(
    "listDefaultNotificationWays:",
    JSON.stringify({
      count: ways.length,
      sample: ways.slice(0, 8).map((w) => ({
        deliveryStrategy: w.deliveryStrategy ?? null,
        deliveryWayCount: w.deliveryWayList?.length ?? 0,
        notificationTypeCount: w.notificationTypeList?.length ?? 0,
        deliveryChannels: w.deliveryWayList?.slice(0, 4).map((dw) => dw.deliveryChannel ?? null) ?? [],
      })),
    }),
  );
  console.log("user-default-notification-ways: OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
