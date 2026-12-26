/**
 * Настройки устройства — `getDeviceSettings` → `updateDeviceSettings` → restore.
 *
 * OpenAPI: `GET|PUT /api/v1/user/devices/{deviceId}/settings` (wire `settings`: string).
 * SDK: `settings` — {@link JsonValue} | `null` (невалидная строка → `null`).
 *
 * Сценарий: взять deviceId сессии (или первое из `listDevices`) → get →
 * update с маркером `_sdkExample` → get + сверка → restore в `finally`.
 *
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import type { JsonValue } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const SDK_EXAMPLE_MARKER = "user-device-settings";

function withMarker(original: JsonValue | null): Record<string, JsonValue> {
  const base: Record<string, JsonValue> =
    original && typeof original === "object" && !Array.isArray(original)
      ? { ...(original as Record<string, JsonValue>) }
      : {};

  return { ...base, _sdkExample: SDK_EXAMPLE_MARKER };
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
    userAgent: "torrow-sdk-example/user-device-settings",
  });

  // 1. Выбираем deviceId: сессия → иначе первое из listDevices.
  const sessionDeviceId: string | null = session.getDeviceInfo().deviceId?.trim() || null;
  const devices = await client.user.devices.list();
  const deviceId: string | null =
    (sessionDeviceId && devices.some((d) => d.deviceId === sessionDeviceId) ? sessionDeviceId : null) ??
    devices.find((d) => typeof d.deviceId === "string" && d.deviceId)?.deviceId ??
    null;
  if (!deviceId) {
    console.log("нет deviceId — пропускаем get/update device settings");
    console.log("user-device-settings: OK (skip)");

    return;
  }
  console.log(
    JSON.stringify({
      deviceIdPrefix: `${deviceId.slice(0, 8)}…`,
      fromSession: deviceId === sessionDeviceId,
      devicesCount: devices.length,
    }),
  );

  // 2. Читаем настройки (сохраняем исходный JSON для restore).
  const before = await client.user.devices.getSettings(deviceId);
  const originalSettings: JsonValue | null = before.settings ?? null;
  console.log("getDeviceSettings (before):", JSON.stringify(summarizeExampleResult(before)));

  // 3. Update с маркером → get + сверка → restore.
  const marked: Record<string, JsonValue> = withMarker(originalSettings);
  let scenarioOk = false;
  let cleanupErr: unknown;
  try {
    const updated = await client.user.devices.updateSettings(deviceId, marked);
    console.log("updateDeviceSettings:", JSON.stringify(summarizeExampleResult(updated)));

    const after = await client.user.devices.getSettings(deviceId);
    console.log("getDeviceSettings (after):", JSON.stringify(summarizeExampleResult(after)));

    const parsed: JsonValue | null | undefined = after.settings;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed) ||
      (parsed as { _sdkExample?: unknown })._sdkExample !== SDK_EXAMPLE_MARKER
    ) {
      throw new Error("getDeviceSettings после update: нет маркера _sdkExample");
    }
    console.log("user-device-settings: OK");
    scenarioOk = true;
  } finally {
    try {
      // null на wire → "{}"; иначе шлюз отвечает 400 на settings=
      await client.user.devices.updateSettings(deviceId, originalSettings ?? {});
      console.log("cleanup restore: original device settings written back");
    } catch (e: unknown) {
      console.error("cleanup updateDeviceSettings (restore) failed:", e);
      cleanupErr ??= e;
    }
  }
  if (scenarioOk && cleanupErr !== undefined) {
    throw cleanupErr;
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
