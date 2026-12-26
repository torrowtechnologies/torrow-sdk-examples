/**
 * Блокировка / разблокировка элементов (общий item-слой): услуга и заметка —
 * `create` → `block` → `unblock` → `delete`.
 *
 * **Права:** `block` / `unblock` выполняет **администратор Torrow**; обычная
 * пользовательская сессия получает отказ **`AccessDenied`** (HTTP 403; пример тогда завершается без ошибки).
 *
 * Те же методы на любом item-фасаде с `TorrowItemFacade`
 * (`client.contacts` / `cases` / `contexts` / `calendars` / `resources` / …) —
 * блокировка не ограничена услугой или заметкой.
 *
 * `block(itemId, reasonId, { reasonText })`: обязательный `reasonId` — из справочника `client.blockReasons` (тоже
 * админский; пустой справочник — пример создаёт временную причину и удаляет её в конце). Текст `reasonText` SDK
 * передаёт под именем параметра домена (`reasonNote` у заметки, `reasonService` у услуги).
 * OpenAPI: `POST /api/v1/{domain}/{itemId}/block|unblock`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  NoteType,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  type NoteItemForCreateOrUpdate,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

const noteDraft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK block-items (note)",
  data: "<p>Note for block / unblock example.</p>",
};

const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK block-items (service)",
  description: "Service for block / unblock example.",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

const REASON_TEXT = "SDK block-items example";

function summarizeBlockInfo(item: {
  blockInfo?: { reasonId?: number; reasonNote?: string | null; blockDate?: Date | null } | null;
}) {
  const bi = item.blockInfo;
  if (!bi) {
    return null;
  }

  return {
    reasonId: bi.reasonId ?? null,
    reasonNote: bi.reasonNote ?? null,
    blockDate: bi.blockDate instanceof Date ? bi.blockDate.toISOString() : (bi.blockDate ?? null),
  };
}

function assertBlocked(label: string, item: { blockInfo?: { blockDate?: Date | null } | null }): void {
  if (item.blockInfo?.blockDate == null) {
    throw new Error(`${label}: ожидался blockInfo.blockDate после block`);
  }
}

function assertUnblocked(
  label: string,
  item: { blockInfo?: { blockDate?: Date | null; reasonId?: number } | null },
): void {
  if (item.blockInfo?.blockDate != null || item.blockInfo?.reasonId != null) {
    throw new Error(`${label}: blockInfo всё ещё заполнен после unblock`);
  }
}

function isAdminOnlyForbidden(e: unknown): boolean {
  return e instanceof TorrowSdkError && e.category === TorrowSdkErrorCategory.AccessDenied;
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
    userAgent: "torrow-sdk-example/block-items-block-unblock",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Причина блокировки: первая действующая из справочника, иначе временная (удаляется в finally).
  let reasonId: number | undefined;
  let createdReasonId: number | undefined;
  try {
    reasonId = (await client.reference.blockReasons.list()).find((reason) => reason.isDeleted !== true)?.id;
  } catch (e: unknown) {
    if (isAdminOnlyForbidden(e)) {
      console.log("blockReasons.list: нет доступа — справочник и block/unblock доступны только администратору Torrow.");

      return;
    }
    throw e;
  }

  let noteId: string | undefined;
  let serviceId: string | undefined;
  try {
    if (reasonId === undefined) {
      createdReasonId = await client.reference.blockReasons.create({ defaultName: REASON_TEXT, order: 0 });
      reasonId = createdReasonId;
      console.log("create block reason:", createdReasonId);
    }

    const note = await client.notes.create(noteDraft, { profileId });
    noteId = note.id ?? undefined;
    if (!noteId) {
      throw new Error("notes.create: нет id");
    }
    console.log("create note:", JSON.stringify(summarizeExampleResult(note)));

    const service = await client.services.create(serviceDraft, { profileId });
    serviceId = service.id ?? undefined;
    if (!serviceId) {
      throw new Error("services.create: нет id");
    }
    console.log("create service:", JSON.stringify(summarizeExampleResult(service)));

    let blockedNote;
    try {
      blockedNote = await client.admin.block(noteId, reasonId, {
        reasonText: REASON_TEXT,
        language: "ru",
      });
    } catch (e: unknown) {
      if (isAdminOnlyForbidden(e)) {
        console.log(
          "notes.block: нет доступа — block/unblock доступны только администратору Torrow, не обычной сессии.",
        );

        return;
      }
      throw e;
    }
    console.log(
      "notes.block:",
      JSON.stringify({ ...summarizeExampleResult(blockedNote), blockInfo: summarizeBlockInfo(blockedNote) }),
    );
    assertBlocked("notes.block", blockedNote);

    const unblockedNote = await client.admin.unblock(noteId);
    console.log(
      "notes.unblock:",
      JSON.stringify({ ...summarizeExampleResult(unblockedNote), blockInfo: summarizeBlockInfo(unblockedNote) }),
    );
    assertUnblocked("notes.unblock", unblockedNote);

    const blockedService = await client.admin.block(serviceId, reasonId, {
      reasonText: REASON_TEXT,
      language: "ru",
    });
    console.log(
      "services.block:",
      JSON.stringify({
        ...summarizeExampleResult(blockedService),
        blockInfo: summarizeBlockInfo(blockedService),
      }),
    );
    assertBlocked("services.block", blockedService);

    const unblockedService = await client.admin.unblock(serviceId);
    console.log(
      "services.unblock:",
      JSON.stringify({
        ...summarizeExampleResult(unblockedService),
        blockInfo: summarizeBlockInfo(unblockedService),
      }),
    );
    assertUnblocked("services.unblock", unblockedService);

    console.log("block-items: note + service — block → unblock — OK");
  } finally {
    if (noteId) {
      const n = await client.notes.delete(noteId);
      console.log(`cleanup note delete: removed ${n} item(s)`);
    }
    if (serviceId) {
      const n = await client.services.delete(serviceId);
      console.log(`cleanup service delete: removed ${n} item(s)`);
    }
    if (createdReasonId !== undefined) {
      await client.reference.blockReasons.delete(createdReasonId);
      console.log(`cleanup block reason delete: ${createdReasonId}`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
