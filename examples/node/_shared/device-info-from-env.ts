/**
 * `deviceInfo` для примеров (`requestToken` / `refresh` / `TokenSession`).
 *
 * - **`deviceId`**: из файла токенов (если передан `tokenStorage`) → **`TORROW_DEVICE_ID`** → **`SDK_examples_` + UUID**
 * - **`deviceType`**: **`TORROW_AUTH_DEVICE_TYPE`** (иначе **`Desktop`**) — в файл сессии не пишется
 */
import type { TokenStorage } from "@torrow/sdk-auth";
import { randomUUID } from "node:crypto";
import { DeviceType, parseDeviceType, type DeviceInfo } from "@torrow/sdk-client";

const EXAMPLE_DEVICE_ID_PREFIX = "SDK_examples_";
const DEFAULT_DEVICE_TYPE: DeviceType = DeviceType.Desktop;

/**
 * Стабильный id устройства: `preferred` → **`TORROW_DEVICE_ID`** → новый
 * **`SDK_examples_` + UUID**.
 */
export function resolveExampleDeviceId(preferred?: string | null): string {
  const fromPreferred = preferred?.trim();
  if (fromPreferred) {
    return fromPreferred;
  }
  const fromEnv = process.env.TORROW_DEVICE_ID?.trim();
  if (fromEnv) {
    return fromEnv;
  }

  return `${EXAMPLE_DEVICE_ID_PREFIX}${randomUUID()}`;
}

export function deviceTypeForAuthFromEnv(): DeviceType {
  const t = process.env.TORROW_AUTH_DEVICE_TYPE?.trim();
  if (!t) {
    return DEFAULT_DEVICE_TYPE;
  }
  const match = parseDeviceType(t);
  if (match) {
    return match;
  }
  console.error(
    `TORROW_AUTH_DEVICE_TYPE must be one of: ${Object.values(DeviceType).join(", ")} (or unset for ${DEFAULT_DEVICE_TYPE}). Got: "${t}".`,
  );
  process.exit(1);
}

/**
 * deviceId из хранилища токенов (или переменных окружения) + deviceType из переменных окружения.
 * Без `tokenStorage` — только env / новый id (эталон OTP без файла сессии).
 */
export async function readDeviceInfoFromEnv(tokenStorage?: TokenStorage): Promise<DeviceInfo> {
  const preferred = tokenStorage ? (await tokenStorage.load()).deviceId : undefined;

  return {
    deviceId: resolveExampleDeviceId(preferred),
    deviceType: deviceTypeForAuthFromEnv(),
  };
}
