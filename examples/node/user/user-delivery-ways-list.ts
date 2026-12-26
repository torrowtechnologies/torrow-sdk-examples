/**
 * Каналы доставки пользователя — `client.user.notifications.listDeliveryWays`.
 *
 * OpenAPI: `GET /api/v1/user/deliveryways`.
 * Это **не** способы входа (`listAccounts`) и **не** `listDefaultNotificationWays`
 * (правила уведомлений). Здесь — `UserDeliveryWay` (Sms / Email / Push / …).
 *
 * Сценарий: list (опционально фильтр по каналам) → sample с маскированным searchValue.
 *
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { DeliveryChannel } from "@torrow/sdk-client";

function maskSearchValue(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  if (value.includes("@")) {
    const at = value.indexOf("@");

    return `${value.slice(0, Math.min(2, at))}…@${value.slice(at + 1)}`;
  }
  if (/^\+?\d+$/.test(value) && value.length > 4) {
    return `…${value.slice(-4)}`;
  }

  return value.length > 4 ? `${value.slice(0, 2)}…` : "…";
}

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/user-delivery-ways-list",
  });

  // 1. Все каналы доставки пользователя.
  const all = await client.user.notifications.listDeliveryWays();
  console.log(
    "listDeliveryWays (all):",
    JSON.stringify({
      count: all.length,
      sample: all.slice(0, 10).map((w) => ({
        deliveryChannel: w.deliveryChannel ?? null,
        searchValueMasked: maskSearchValue(w.searchValue),
        hasDeliveryParameters: Boolean(w.deliveryParameters),
      })),
    }),
  );

  // 2. Тот же endpoint с фильтром по каналам (Email + Sms).
  const filtered = await client.user.notifications.listDeliveryWays({
    deliveryChannelList: [DeliveryChannel.Email, DeliveryChannel.Sms],
  });
  console.log(
    "listDeliveryWays (Email|Sms):",
    JSON.stringify({
      count: filtered.length,
      channels: filtered.map((w) => w.deliveryChannel ?? null),
    }),
  );
  console.log("user-delivery-ways-list: OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
