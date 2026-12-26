/**
 * Поведение ресурса — create → `getBehaviorSettings` → `patchBehaviorSettings` (с `versionToCheck`) →
 * сверка результата, `resource.behaviorSettings` и implicit `tags` → delete.
 *
 * `behaviorSettings` хранится в `tags` (`3600:MarginTime`, `N:lockId`); персист — `PUT .../resources/{id}/tags`
 * (тело `PUT /resources/{id}` поле `tags` игнорирует).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  TorrowSdkError,
  type ResourceItemBehaviorSettings,
  type ResourceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { summarizeBehaviorSettings, summarizeExampleResult } from "../_shared/log-example-result.js";

// Временный ресурс + патч behaviorSettings
const draft: ResourceItemForCreateOrUpdate = {
  name: "SDK resource-items-behavior-settings (temp)",
  description: "Temporary resource for behaviorSettings example.",
};

const settingsPatch: ResourceItemBehaviorSettings = {
  marginTimeSec: 3600,
  lockId: 11432744,
};

const expectedTags = ["3600:MarginTime", "11432744:lockId"] as const;

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/resource-items-behavior-settings",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Создание временного ресурса
  const created = await client.resources.create(draft, { profileId });
  const resourceId = created.id;
  if (!resourceId) {
    throw new Error("create: в ответе нет id ресурса");
  }
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // Чтение behaviorSettings до обновления
  const before = await client.resources.getBehaviorSettings(resourceId);
  console.log("before behaviorSettings:");
  console.log(JSON.stringify(summarizeBehaviorSettings(before.settings)));

  // Частичное изменение behaviorSettings (PUT .../tags с проверкой прочитанной версии)
  const written = await client.resources.patchBehaviorSettings(resourceId, settingsPatch, {
    versionToCheck: before.version,
  });
  if (!written.changed || written.version <= before.version) {
    throw new Error(`patchBehaviorSettings: ожидалась запись с новой версией, получено ${JSON.stringify(written)}`);
  }

  // Чтение после обновления + сырые tags: resource.behaviorSettings читается тем же разборщиком
  const afterItem = await client.resources.get(resourceId);
  const after = afterItem.behaviorSettings ?? {};
  console.log("after behaviorSettings:");
  console.log(JSON.stringify(summarizeBehaviorSettings(after)));
  console.log("after tags:", JSON.stringify(afterItem.tags ?? []));

  if (after.marginTimeSec !== settingsPatch.marginTimeSec || after.lockId !== settingsPatch.lockId) {
    throw new Error(
      `behaviorSettings mismatch: expected ${JSON.stringify(settingsPatch)}, got ${JSON.stringify(after)}`,
    );
  }
  const tags = afterItem.tags ?? [];
  const missing = expectedTags.filter((t) => !tags.includes(t));
  if (missing.length > 0) {
    throw new Error(`tags missing implicit values: ${JSON.stringify(missing)}; tags=${JSON.stringify(tags)}`);
  }

  // Удаление временного ресурса
  const deletedCount = await client.resources.delete(resourceId);
  console.log(`delete: removed ${deletedCount} item(s)`);
  console.log("resource-items-behavior-settings: create → get/update behavior (+tags) → delete — OK");
}

main().catch((e: unknown) => {
  // После Unknown сначала независимое чтение: запись могла примениться.
  // Автоматический повтор или удаление после отказа здесь не выполняются.
  console.error(
    e instanceof TorrowSdkError
      ? e.toJSON()
      : { message: "Пример остановлен; исследуйте ошибку в защищённой диагностике." },
  );
  process.exit(1);
});
