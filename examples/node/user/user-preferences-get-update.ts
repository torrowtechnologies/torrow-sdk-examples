/**
 * User preferences — `client.user.preferences.get` → `update` → `get` → restore; язык аккаунта → `withLanguage`.
 *
 * OpenAPI: `GET /api/v1/user/preferences`, `PATCH /api/v1/user/preferences` (меняются только переданные поля).
 * Настройки хранит сервер: язык и часовой пояс аккаунта, общие для всех устройств. Произвольный JSON приложения —
 * `client.user.settings` (пример `user-settings-get-update.ts`).
 *
 * Сценарий: читаем настройки, переключаем язык аккаунта (`ru` ↔ `en`), сверяем `get`, отправляем запрос клиентом на
 * языке аккаунта и в `finally` возвращаем исходный язык.
 *
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

async function main(): Promise<void> {
  // Auth (openExampleAuthSession): токены из файла сессии, при необходимости — вход по коду.
  // Готовый API-клиент: access-токен подставляется сам.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/user-preferences-get-update",
  });

  // 1. Читаем настройки аккаунта: язык (`null` — не выбран) и часовой пояс.
  const before = await client.user.preferences.get();
  console.log("get (before):", JSON.stringify(before));

  // 2. Выбираем другой язык: так видно, что update действительно изменил значение.
  const originalLanguage = before.language ?? null;
  const otherLanguage = originalLanguage === "en" ? "ru" : "en";

  let scenarioOk = false;
  let cleanupErr: unknown;
  try {
    // 3. Меняем только язык: пропущенные поля (пояс, режим пояса) сервер не трогает.
    const updated = await client.user.preferences.update({ language: otherLanguage });
    console.log("update:", JSON.stringify(summarizeExampleResult(updated)));

    // 4. Читаем снова: язык новый, пояс прежний.
    const after = await client.user.preferences.get();
    console.log("get (after):", JSON.stringify(after));
    if (after.language !== otherLanguage || after.timeZone !== before.timeZone) {
      throw new Error(`user.preferences после update: ожидался язык ${otherLanguage} и прежний пояс`);
    }

    // 5. Язык аккаунта → язык запросов: ответы и уведомления сервера пойдут на нём.
    const localized = client.withLanguage(otherLanguage);
    console.log("withLanguage:", localized.config.language);
    await localized.user.preferences.get();

    console.log("user-preferences-get-update: OK");
    scenarioOk = true;
  } finally {
    // 6. Cleanup: возвращаем исходный язык. Если его не было (`null`), сбросить язык API не позволяет —
    // оставляем `ru`, язык сервера по умолчанию.
    try {
      await client.user.preferences.update({ language: originalLanguage ?? "ru" });
      console.log("cleanup restore: language", originalLanguage ?? "ru");
    } catch (e: unknown) {
      console.error("cleanup user.preferences.update (restore) failed:", e);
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
