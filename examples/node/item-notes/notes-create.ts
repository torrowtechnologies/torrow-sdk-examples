/**
 * создать заметку — `client.notes.create` → `get` + сверка → cleanup `delete`.
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 * Payload заметки — константы в файле; `profileId` — из `profiles.list`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { NoteType, PublicityType, type NoteItemForCreateOrUpdate } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { assertExampleDraftSubtreeMatchesRead } from "../_shared/assert-example-data.js";

const draft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK example note",
  data: "<p>Hello from torrow-sdk-ts example (session helper).</p>",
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
    userAgent: "torrow-sdk-example/55-notes-create",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let createdId: string | undefined;
  let primaryFailed = false;
  let primaryError: unknown;

  try {
    // Создание заметки с минимальным телом. Только успешный ответ с id разрешает cleanup.
    const created = await client.notes.create(draft, {
      profileId,
      publicityType: PublicityType.PublicAvailable,
    });
    console.log(JSON.stringify(summarizeExampleResult(created)));
    createdId = created.id ?? undefined;
    if (!createdId) {
      throw new Error("create: успешный ответ не содержит id для чтения и безопасного cleanup");
    }

    // Чтение заметки и содержательная сверка созданного элемента.
    const read = await client.notes.get(createdId);
    console.log(JSON.stringify(summarizeExampleResult(read)));

    // Публичность задаётся через create-options и поэтому проверяется отдельно от draft.
    if (read.publicityType !== PublicityType.PublicAvailable) {
      throw new Error(`create: ожидалась публичность PublicAvailable, получено ${String(read.publicityType)}`);
    }
    assertExampleDraftSubtreeMatchesRead(draft, read, { context: "notes-create" });
    console.log("Заметка создана и прочитана успешно");
  } catch (error: unknown) {
    primaryFailed = true;
    primaryError = error;
  }

  // Очищаем только заметку с подтверждённым id; ошибка cleanup не скрывает первичный отказ проверки.
  if (createdId) {
    try {
      const deletedCount = await client.notes.delete(createdId);
      console.log(`cleanup delete: removed ${deletedCount} item(s)`);
    } catch (cleanupError: unknown) {
      console.error(`cleanup заметки не подтверждён; проверьте noteId=${createdId}. Повтора нет.`);
      if (!primaryFailed) {
        throw cleanupError;
      }
    }
  }

  if (primaryFailed) {
    throw primaryError;
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
