/**
 * Дефолтный профиль: `user.profiles.createDefault` + `user.profiles.setDefault` + restore.
 *
 * OpenAPI:
 * - `POST /api/v1/user/defaultprofile` — создать и назначить дефолт
 * - `PUT /api/v1/user/defaultprofile` — выбрать дефолт по contactId
 * - `GET /api/v1/user/defaultprofile` — проверка
 *
 * Сценарий: сохранить текущий дефолт → `user.profiles.createDefault` (эфемерный) →
 * строгая сверка через `raw.get` → `user.profiles.setDefault(original)` →
 * `user.profiles.delete` эфемерного.
 *
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { ProfileType, type UserProfileItemForAdd } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const createBody: UserProfileItemForAdd = {
  name: "SDK user-default-profile-set (temp)",
  profileType: ProfileType.MyProfile,
};

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/user-default-profile-set",
  });

  // Здесь нужен точный серверный default: user.profiles.getDefault может вернуть запасной
  // профиль и не позволяет узнать, была ли настройка задана. Узкий raw GET нужен
  // только для сохранения/сверки настройки; все записи выполняются фасадами.
  // Тип ответа (ContactItem схемы) raw выводит из операции OpenAPI; ответ без тела даёт undefined.
  const readServerDefaultProfile = () => client.raw.get("/api/v1/user/defaultprofile");

  // 1. Текущий серверный default — вернём его в конце.
  const original = await readServerDefaultProfile();
  const originalId = original?.id;
  if (!originalId) {
    throw new Error(
      "Серверный default-профиль не задан или не содержит id. Сценарий остановлен до записи: SDK не поддерживает восстановление отсутствующей настройки.",
    );
  }
  console.log("server default (before):", JSON.stringify(summarizeExampleResult(original)));

  let createdId: string | undefined;
  let scenarioOk = false;
  let cleanupErr: unknown;
  try {
    // 2. createDefault — создаёт Профиль и делает его дефолтным.
    const created = await client.user.profiles.createDefault(createBody);
    createdId = created.id ?? undefined;
    if (!createdId) {
      throw new Error("createDefault: в ответе нет id");
    }
    console.log(
      "createDefault:",
      JSON.stringify({
        ...summarizeExampleResult(created),
        sameIdAsOriginal: createdId === originalId,
      }),
    );

    // 3. Проверяем именно серверную настройку, без запасного выбора SDK.
    const afterCreate = await readServerDefaultProfile();
    if (afterCreate?.id !== createdId) {
      throw new Error(`после createDefault: default ${afterCreate?.id} !== created ${createdId}`);
    }
    console.log("server default (after create):", JSON.stringify(summarizeExampleResult(afterCreate)));

    // 4. setDefault проверяет членство original через profiles.list,
    // затем возвращает исходный дефолт одним PUT. Узкий raw GET выше нужен только
    // для точной исходной настройки, а не для защиты записи SDK.
    const restored = await client.user.profiles.setDefault(originalId);
    if (restored.id !== originalId) {
      throw new Error(`setDefault: ожидали ${originalId}, получили ${restored.id ?? "null"}`);
    }
    console.log("setDefault (restore):", JSON.stringify(summarizeExampleResult(restored)));

    // Повторным строгим чтением доказываем, что сервер сохранил восстановленный default.
    const afterRestore = await readServerDefaultProfile();
    if (afterRestore?.id !== originalId) {
      throw new Error(`server default после restore: ${afterRestore?.id} !== original ${originalId}`);
    }

    // Завершаем основной сценарий только после проверки восстановленной настройки.
    console.log("user-default-profile-set: OK");
    scenarioOk = true;
  } finally {
    // 5. Cleanup: убедиться, что дефолт — original; удалить эфемерный профиль.
    try {
      const current = await readServerDefaultProfile();
      if (current?.id !== originalId) {
        await client.user.profiles.setDefault(originalId);
        console.log("cleanup: default profile restored to original");
      }
    } catch (e: unknown) {
      console.error("cleanup setDefault failed:", e);
      cleanupErr ??= e;
    }

    // Созданную связь снимаем лишь после проверки исходного default и обоих Профилей.
    if (createdId && createdId !== originalId) {
      try {
        // Даже если восстановление выше не бросило ошибку, сначала доказываем
        // исходный серверный default и наличие второго Профиля на учётке.
        const current = await readServerDefaultProfile();
        const profiles = await client.user.profiles.list();
        if (
          current?.id !== originalId ||
          profiles.length < 2 ||
          !profiles.some((profile) => profile.id === originalId) ||
          !profiles.some((profile) => profile.id === createdId)
        ) {
          cleanupErr ??= new Error(
            "cleanup: исходный default или второй Профиль не подтверждён; снятие связи остановлено",
          );
          console.error("cleanup profiles.delete skipped: исходный default или второй Профиль не подтверждён");
        } else {
          const remaining = await client.user.profiles.delete(createdId);
          console.log(`cleanup profiles.delete: remaining profiles count=${remaining.length}`);
        }
      } catch (e: unknown) {
        console.error("cleanup profiles.delete failed:", e);
        cleanupErr ??= e;
      }
    } else if (createdId && createdId === originalId) {
      console.log("cleanup: createDefault вернул тот же id — profiles.delete пропущен");
    }
  }

  // Ошибка очистки после успешного сценария тоже делает запуск неуспешным.
  if (scenarioOk && cleanupErr !== undefined) {
    throw cleanupErr;
  }
}

// Передаём отказ вызывающему процессу через ненулевой код завершения.
main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
