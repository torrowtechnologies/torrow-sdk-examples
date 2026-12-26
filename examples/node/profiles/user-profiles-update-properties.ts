/**
 * Обновить свойства Профиля — `client.user.profiles.updateProfileProperties`
 * (`PUT .../profileproperties`: color, availabilityNote, …).
 *
 * Ответ фасада — **`TorrowObject | undefined`** (`id`/`meta`), не полный `ContactItem`
 * (поэтому в summary нет `name` — это не потеря имени). Сверку свойств делаем через
 * `profiles.list` / `contacts.get` → `profileProperties`.
 *
 * Эфемерный профиль: add → update → read+assert → проверка другого default → remove в `finally`.
 * При отказе временный профиль остаётся для ручной проверки.
 *
 * **Сессия:** см. **`examples/node/_shared/README.md`**.
 *
 * participation / `updateParticipationProfile` — см. `docs/guides/participation.md` и
 * `examples/node/participation/`; e2e здесь не дублируем.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { ProfileType, type ProfileProperties, type UserProfileItemForAdd } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { removeTemporaryProfile } from "../_shared/remove-temporary-profile.js";
import { assertExampleSavedMatchesServer } from "../_shared/assert-example-data.js";

const createBody: UserProfileItemForAdd = {
  name: "SDK profiles example update-properties",
  profileType: ProfileType.MyProfile,
};

const propsBody: ProfileProperties = {
  color: "#4a90d9",
  availabilityNote: "SDK profiles example availability note",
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
    userAgent: "torrow-sdk-example/user-profiles-update-properties",
  });

  let createdId: string | undefined;
  let scenarioOk = false;
  let cleanupErr: unknown;
  try {
    // Создаём отдельный Профиль и сохраняем id только после подтверждения ответа.
    const created = await client.user.profiles.create(createBody);
    createdId = created.id ?? undefined;
    if (!createdId) {
      throw new Error("profiles.create: в ответе нет id");
    }
    console.log("add:", JSON.stringify(summarizeExampleResult(created)));

    // Меняем только свойства; ответ PUT должен указывать на тот же Профиль.
    const updated = await client.user.profiles.updateProfileProperties(createdId, propsBody);
    if (!updated?.id) {
      throw new Error("updateProfileProperties: ожидался TorrowObject с id");
    }
    if (updated.id !== createdId) {
      throw new Error(`updateProfileProperties: id ответа ${updated.id} !== созданного профиля ${createdId}`);
    }
    console.log(
      "updateProfileProperties:",
      JSON.stringify({
        torrowObjectIdPrefix: `${updated.id.slice(0, 8)}…`,
        hasMeta: updated.meta != null,
      }),
    );

    // Ответ PUT — не ContactItem; читаем список и сверяем сохранённые свойства.
    const fromList = (await client.user.profiles.list()).find((p) => p.id === createdId);
    if (!fromList) {
      throw new Error("profiles.list: созданный Профиль не найден после update");
    }
    assertExampleSavedMatchesServer(
      propsBody,
      fromList.profileProperties ?? {},
      [
        {
          label: "color (case-insensitive)",
          expected: (d) => (typeof d.color === "string" ? d.color.toLowerCase() : d.color),
          actual: (pp) =>
            typeof (pp as ProfileProperties).color === "string"
              ? (pp as ProfileProperties).color!.toLowerCase()
              : (pp as ProfileProperties).color,
        },
        {
          label: "availabilityNote",
          expected: (d) => d.availabilityNote,
          actual: (pp) => (pp as ProfileProperties).availabilityNote,
        },
      ],
      "user-profiles-update-properties/list",
    );

    // Отдельно проверяем, что endpoint profileproperties сохранил исходное имя.
    if (fromList.name !== createBody.name) {
      throw new Error(
        `name после update: expected ${JSON.stringify(createBody.name)} — actual ${JSON.stringify(fromList.name)}`,
      );
    }

    console.log(
      "read profileProperties:",
      JSON.stringify({
        name: fromList.name,
        color: fromList.profileProperties?.color ?? null,
        availabilityNote: fromList.profileProperties?.availabilityNote ?? null,
      }),
    );

    // Объявляем успех только после обеих проверок состояния сервера.
    console.log("user-profiles-update-properties: OK");
    scenarioOk = true;
  } finally {
    // Удаляем только Профиль этого запуска, если доказан другой выбранный default.
    // Ошибку очистки сохраняем до выхода из finally, чтобы не скрыть ошибку сценария.
    if (createdId) {
      try {
        const remaining = await removeTemporaryProfile(client, createdId);
        console.log(`cleanup remove: remaining profiles count=${remaining.length}`);
      } catch (e: unknown) {
        console.error("cleanup profiles.delete failed:", e);
        cleanupErr ??= e;
      }
    }
  }

  // Если сценарий был успешен, не скрываем последующий отказ очистки.
  if (scenarioOk && cleanupErr !== undefined) {
    throw cleanupErr;
  }
}

// Передаём отказ вызывающему процессу через ненулевой код завершения.
main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
