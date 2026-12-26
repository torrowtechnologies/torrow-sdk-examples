/**
 * User settings — `client.user.settings.get` → `update` → `get` → restore.
 *
 * OpenAPI: `GET /api/v1/user/settings`, `PUT /api/v1/user/settings/update` (wire `settings`: string).
 * SDK: `settings` — {@link JsonValue} | `null` (невалидная строка → `null`).
 *
 * Сценарий: читаем текущие настройки, пишем маркер `_sdkExample`, сверяем `get`,
 * в `finally` возвращаем исходный JSON.
 *
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import type { JsonValue } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const SDK_EXAMPLE_MARKER = "user-settings-get-update";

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
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/user-settings-get-update",
  });

  // 1. Читаем текущие настройки пользователя (сохраняем исходный JSON для restore).
  const before = await client.user.settings.get();
  const originalSettings: JsonValue | null = before.settings ?? null;
  console.log("get (before):", JSON.stringify(summarizeExampleResult(before)));

  // 2. Готовим тело update: вклеиваем маркер `_sdkExample`.
  const marked: Record<string, JsonValue> = withMarker(originalSettings);
  let scenarioOk = false;
  let cleanupErr: unknown;
  try {
    // 3. Сохраняем настройки с маркером.
    const updated = await client.user.settings.update({ settings: marked });
    console.log("update:", JSON.stringify(summarizeExampleResult(updated)));

    // 4. Читаем снова и сверяем маркер.
    const after = await client.user.settings.get();
    console.log("get (after):", JSON.stringify(summarizeExampleResult(after)));

    const parsed: JsonValue | null | undefined = after.settings;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed) ||
      (parsed as { _sdkExample?: unknown })._sdkExample !== SDK_EXAMPLE_MARKER
    ) {
      throw new Error("userSettings.get после update: нет маркера _sdkExample");
    }

    console.log("user-settings-get-update: OK");
    scenarioOk = true;
  } finally {
    // 5. Cleanup: возвращаем исходный JSON settings (даже при ошибке сверки).
    try {
      await client.user.settings.update({ settings: originalSettings });
      console.log("cleanup restore: original settings written back");
    } catch (e: unknown) {
      console.error("cleanup userSettings.update (restore) failed:", e);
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
