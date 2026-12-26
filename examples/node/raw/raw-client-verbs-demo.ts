/**
 * `client.raw.post` / `get` / `put` / `delete` на эфемерной заметке.
 *
 * Путь задаётся шаблоном OpenAPI (`/api/v1/notes/{torrowId}`), значения параметров — в `path`; query, тело и ответ
 * типизируются по этой операции, поэтому дженерик не нужен. OpenAPI update notes = **PUT** (не PATCH).
 * `RawClient.patch` есть, но здесь не вызываем: типичный item update — PUT; PATCH — доменные order-эндпоинты.
 *
 * Тела create/update и id — в коде; id из ответа `post`. Raw **не** делает `applyItemCreateDefaults` —
 * в create явно `discriminator` + `publicityType` (оба исключены из `NoteItemForCreateOrUpdate`).
 *
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { NoteType, Discriminator, PublicityType, type NoteItemForCreateOrUpdate } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Тело create для raw: поля как у фасада + то, что фасад иначе добивает сам (applyItemCreateDefaults).
const createdNote = {
  noteType: NoteType.Html,
  name: "SDK raw-client-verbs-demo (create)",
  data: "<p>Hello from torrow-sdk-ts raw-client-verbs-demo.</p>",
  discriminator: Discriminator.NoteItem,
  publicityType: PublicityType.Personal,
};

// Поля update (ниже смержим с ответом get, чтобы не потерять version и пр.)
const updatedFields: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK raw-client-verbs-demo (updated)",
  data: "<p>Updated body from raw-client-verbs-demo.</p>",
};

// Удаляем только саму заметку: дочерних и закреплённых элементов у неё нет.
const deleteQuery = { cascade: false, withPinnedItems: false };

async function main(): Promise<void> {
  // Сессия примера: восстановление токенов из файла или OTP; access-токен клиент подставляет сам.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/raw-client-verbs-demo",
  });

  // Профиль нужен в query create (как у notes.create); берём первый с учётки
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let noteId: string | undefined;
  let scenarioOk = false;
  let cleanupErr: unknown;
  try {
    // 1) POST — создать заметку (путь без параметров, query + body 1:1 с OpenAPI)
    const created = await client.raw.post("/api/v1/notes", {
      query: { profileId },
      body: createdNote,
    });
    noteId = created.id ?? undefined;
    if (!noteId) {
      throw new Error("raw.post /api/v1/notes: в ответе нет id");
    }
    console.log("raw.post:", JSON.stringify(summarizeExampleResult(created)));

    // 2) GET по шаблону пути: SDK подставит и закодирует torrowId сам.
    const viaGet = await client.raw.get("/api/v1/notes/{torrowId}", { path: { torrowId: noteId } });
    if (viaGet.id !== noteId || viaGet.name !== createdNote.name) {
      throw new Error("raw.get: прочитана не та заметка, что создана");
    }
    console.log("raw.get:", JSON.stringify(summarizeExampleResult(viaGet)));

    // 3) PUT — полная замена: merge прочитанного item + новые поля (иначе version и прочие поля потеряются)
    const updated = await client.raw.put("/api/v1/notes/{torrowId}", {
      path: { torrowId: noteId },
      body: { ...viaGet, ...updatedFields },
    });
    if (updated.name !== updatedFields.name) {
      throw new Error("raw.put: в ответе не новое имя заметки");
    }
    console.log("raw.put:", JSON.stringify(summarizeExampleResult(updated)));

    // 4) DELETE — ответ envelope DeleteResponse (фасад разворачивает его в число; raw возвращает как есть)
    const deleted = await client.raw.delete("/api/v1/notes/{torrowId}", {
      path: { torrowId: noteId },
      query: deleteQuery,
    });
    console.log("raw.delete:", JSON.stringify(summarizeExampleResult(deleted)));

    // Успешный delete в try — сбрасываем id, чтобы finally не удалял повторно
    noteId = undefined;
    console.log("raw-client-verbs-demo: post → get → put → delete — OK");
    scenarioOk = true;
  } finally {
    // Если сценарий упал после create — удаляем только заметку этого запуска (не list()[0])
    // throw после finally — иначе no-unsafe-finally (маскирует ошибку try)
    if (noteId) {
      try {
        await client.raw.delete("/api/v1/notes/{torrowId}", { path: { torrowId: noteId }, query: deleteQuery });
        console.log("cleanup raw.delete: done");
      } catch (e: unknown) {
        console.error("cleanup raw.delete failed:", e);
        cleanupErr ??= e;
      }
    }
  }

  // Cleanup-ошибка не должна прятать успех сценария, но и не должна молча пропасть
  if (scenarioOk && cleanupErr !== undefined) {
    throw cleanupErr;
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
