/**
 * Создать Профиль телом контакта — `client.user.profiles.create` (`POST /api/v1/user/profiles`).
 *
 * Минимальное тело: `name` + `profileType: ProfileType.MyProfile`. Тип **`UserProfileItemForAdd`**.
 * При создании профиля фасад заполняет `visitCard` и `name`, если они не заданы.
 * Эфемерный профиль снимается в `finally` только при доказанном другом default;
 * иначе остаётся для ручной проверки.
 *
 * **Сессия:** см. **`examples/node/_shared/README.md`**.
 *
 * participation / `updateParticipationProfile` — см. `docs/guides/participation.md` и
 * `examples/node/participation/`; e2e здесь не дублируем.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { ProfileType, CommunicationType, generateRid, type UserProfileItemForAdd } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { removeTemporaryProfile } from "../_shared/remove-temporary-profile.js";
import { assertGeneratedRid, assertPreservedRid, assertRidWasNotAdded } from "../_shared/assert-rid.js";

// Смешиваем автоматически назначаемые и заранее заданные RID, чтобы проверить оба пути создания.
const explicitAddressRid = generateRid();
const explicitCommunicationRid = generateRid();
const explicitDateRid = generateRid();

const body: UserProfileItemForAdd = {
  name: "SDK profiles example add-body",
  profileType: ProfileType.MyProfile,
  addresses: [
    { addressName: "automatic", addressString: "Москва" },
    { rid: explicitAddressRid, addressName: "stable", addressString: "Санкт-Петербург" },
  ],
  communications: [
    { name: "automatic", type: CommunicationType.Email, value: "automatic@example.test" },
    {
      rid: explicitCommunicationRid,
      name: "stable",
      type: CommunicationType.Email,
      value: "stable@example.test",
    },
  ],
  dates: [
    { name: "automatic", date: new Date("2030-01-01T10:00:00.000Z") },
    { rid: explicitDateRid, name: "stable", date: new Date("2030-01-02T10:00:00.000Z") },
  ],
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
    userAgent: "torrow-sdk-example/user-profiles-add-body",
  });

  let createdId: string | undefined;
  let scenarioOk = false;
  let cleanupErr: unknown;
  try {
    // Создаём временный Профиль и сохраняем подтверждённый id для точечной очистки.
    const created = await client.user.profiles.create(body);
    createdId = created.id ?? undefined;
    if (!createdId) {
      throw new Error("profiles.create: в ответе нет id");
    }
    console.log("add:", JSON.stringify(summarizeExampleResult(created)));

    // Проверяем RID-контракт контактных структур: новые RID появились, заданные сохранились, draft не изменён.
    assertGeneratedRid(created.addresses?.[0]?.rid, "profile.addresses[0]");
    assertPreservedRid(created.addresses?.[1]?.rid, explicitAddressRid, "profile.addresses[1]");
    assertGeneratedRid(created.communications?.[0]?.rid, "profile.communications[0]");
    assertPreservedRid(created.communications?.[1]?.rid, explicitCommunicationRid, "profile.communications[1]");
    assertGeneratedRid(created.dates?.[0]?.rid, "profile.dates[0]");
    assertPreservedRid(created.dates?.[1]?.rid, explicitDateRid, "profile.dates[1]");
    assertRidWasNotAdded(body.addresses?.[0]?.rid, "profile draft.addresses[0]");
    assertRidWasNotAdded(body.communications?.[0]?.rid, "profile draft.communications[0]");
    assertRidWasNotAdded(body.dates?.[0]?.rid, "profile draft.dates[0]");
    console.log("RID структур профиля: automatic + explicit — OK");

    // Успех фиксируем только после проверок созданного ответа и исходного тела.
    console.log("user-profiles-add-body: OK");
    scenarioOk = true;
  } finally {
    // Удаляем только Профиль этого запуска, если подтверждён другой выбранный default.
    // Ошибку очистки сохраняем до выхода из finally, чтобы не скрыть исходный отказ.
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

  // При успешном основном сценарии отказ очистки должен сделать запуск неуспешным.
  if (scenarioOk && cleanupErr !== undefined) {
    throw cleanupErr;
  }
}

// Передаём отказ вызывающему процессу через ненулевой код завершения.
main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
