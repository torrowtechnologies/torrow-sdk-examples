/**
 * Список устройств пользователя — `client.user.devices.list` (+ опционально `deleteDevice`).
 *
 * OpenAPI: `GET /api/v1/user/devices`, `DELETE /api/v1/user/devices/{deviceId}`.
 * Активность берём из `info.lastModified` (fallback: `info.createDate`).
 *
 * Сценарий: list → если есть устройства с активностью старше 1 месяца —
 * удалить самое старое (не трогая deviceId текущей сессии); иначе — сообщение,
 * что удалять нечего.
 *
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import type { DeviceInfo } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

/** Порог «давней» активности: старше 1 месяца. */
const INACTIVE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

function deviceActivityAt(d: DeviceInfo): Date | null {
  const lm = d.info?.lastModified;
  if (lm instanceof Date && !Number.isNaN(lm.getTime())) {
    return lm;
  }
  const cd = d.info?.createDate;
  if (cd instanceof Date && !Number.isNaN(cd.getTime())) {
    return cd;
  }

  return null;
}

function summarizeDevice(d: DeviceInfo) {
  const at = deviceActivityAt(d);

  return {
    deviceIdPrefix: d.deviceId ? `${d.deviceId.slice(0, 8)}…` : null,
    deviceType: d.deviceType ?? null,
    description: d.description?.slice(0, 40) ?? null,
    activityAt: at?.toISOString() ?? null,
  };
}

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client, session } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/user-devices-list",
  });

  // deviceId текущей сессии — не удаляем (иначе можно выбить свой refresh/сессию).
  const sessionDeviceId = session.getDeviceInfo().deviceId?.trim() || process.env.TORROW_DEVICE_ID?.trim() || null;

  // 1. Список устройств пользователя.
  const devices = await client.user.devices.list();
  console.log("listDevices:", JSON.stringify(summarizeExampleResult(devices)));
  console.log("devices sample:", JSON.stringify(devices.slice(0, 8).map(summarizeDevice)));

  // 2. Кандидаты на удаление: активность старше 1 месяца, не текущая сессия, есть deviceId.
  const cutoff = new Date(Date.now() - INACTIVE_AFTER_MS);
  const stale = devices.filter((d) => {
    if (!d.deviceId) {
      return false;
    }
    if (sessionDeviceId && d.deviceId === sessionDeviceId) {
      return false;
    }
    const at = deviceActivityAt(d);
    if (!at) {
      return false;
    }

    return at.getTime() < cutoff.getTime();
  });

  if (stale.length === 0) {
    // 3a. Старых устройств нет — удалять нечего.
    console.log(
      JSON.stringify({
        deleteDevice: "skip",
        reason: "нет устройств для удаления (нет активности старше 1 месяца)",
        cutoff: cutoff.toISOString(),
        sessionDeviceIdPrefix: sessionDeviceId ? `${sessionDeviceId.slice(0, 8)}…` : null,
      }),
    );
    console.log("user-devices-list: OK");

    return;
  }

  // 3b. Самое старое по дате активности.
  stale.sort((a, b) => {
    const ta = deviceActivityAt(a)!.getTime();
    const tb = deviceActivityAt(b)!.getTime();

    return ta - tb;
  });
  const oldest = stale[0]!;
  const oldestId = oldest.deviceId!;
  console.log("delete candidate (oldest stale):", JSON.stringify(summarizeDevice(oldest)));

  // 4. Удаляем самое старое «протухшее» устройство.
  const deleted = await client.user.devices.delete(oldestId);
  console.log(
    JSON.stringify({
      deleteDevice: "ok",
      deviceIdPrefix: `${oldestId.slice(0, 8)}…`,
      deleteCount: deleted,
      staleCandidates: stale.length,
    }),
  );
  console.log("user-devices-list: OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
