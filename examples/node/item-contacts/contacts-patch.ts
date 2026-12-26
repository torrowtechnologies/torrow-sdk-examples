/**
 * Временный контакт: замена каналов/визитки, CAS, очистка и no-op.
 * Создаёт и удаляет свой элемент; сессия — через общий auth helper (env только для auth).
 * Сообщения показывают пройденные шаги и итог; при отказе автоматических retry/cleanup нет.
 */
import {
  CommunicationType,
  type ContactItemForCreateOrUpdate,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  TorrowSdkEffectState,
  type ContactItemPatch,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

// Данные сущности — литералы; общий auth helper использует env только для сессии.
const fields: ContactItemPatch = {
  name: "Контакт SDK patch",
  company: "Студия",
  description: "Обновлено частично",

  // Массив заменяется целиком: существующие каналы, которые нужно сохранить, следует включить явно.
  communications: [{ type: CommunicationType.Email, value: "sdk-example@example.test", order: 0 }],
  visitCard: {
    fields: [
      { number: 0, value: "Контакт SDK patch" },
      { number: 1, value: "Студия" },
    ],
  },
};

const createDraft: ContactItemForCreateOrUpdate = { name: "Временный контакт SDK", description: "Исходное описание" };

const clearFields: ContactItemPatch = { description: null, communications: [] };

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/contacts-patch" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Для создания временного контакта нужен профиль пользователя");
  }
  console.log("Выбрать профиль: OK");

  // Проверяем запись на временном контакте. Обычные поля существующего профиля можно менять тем же contacts.patch(profileContactId, fields).
  // Создать временный контакт.
  const created = await client.contacts.create(createDraft, { profileId });
  if (!created.id) {
    throw new Error("create не вернул ID контакта");
  }
  const itemId = created.id;
  console.log("Создать временный контакт:", JSON.stringify({ itemId }));

  // Прочитать контакт и проверить версию.
  const before = await client.contacts.get(itemId);
  const version = before.meta?.version;
  if (!version) {
    throw new Error("Для явного CAS нужна версия всего контакта, не personalInfo.meta");
  }
  console.log("Прочитать контакт и проверить версию:", JSON.stringify({ version }));

  // Внешняя версия защищает решение, принятое по before; patch всегда дополнительно проверяет её через CAS PUT.
  // Изменить поля с явной проверкой версии.
  const updated = await client.contacts.patch(itemId, fields, { versionToCheck: version });
  console.log(
    "Изменить поля с явной проверкой версии:",
    JSON.stringify({ changed: updated.changed, version: updated.item.meta?.version }),
  );

  // Пропущенные поля сохраняются. Null очищает описание; пустой массив явно удаляет все каналы.
  // Очистить описание и каналы связи.
  const cleared = await client.contacts.patch(itemId, clearFields);
  if (!cleared.item.name) {
    throw new Error("ACK не содержит название контакта");
  }
  console.log("Очистить описание и каналы связи:", JSON.stringify({ changed: cleared.changed }));

  // Проверить no-op без повторной записи.
  const repeatFields: ContactItemPatch = { name: cleared.item.name };
  const unchanged = await client.contacts.patch(itemId, repeatFields);

  if (unchanged.changed) {
    throw new Error("Ожидался no-op без повторного PUT");
  }
  console.log(
    "Проверить no-op без повторной записи:",
    JSON.stringify({ noOp: !unchanged.changed, version: unchanged.item.meta?.version }),
  );

  // Свойства профиля/настройки контакта выполняются отдельно: profiles.updateProfileProperties / contacts.updateContactProperties.
  // Удалять временный контакт можно только после успешных ACK и с последней подтверждённой версией.
  // Удалить временный контакт.
  const lastVersion = unchanged.item.meta?.version;
  if (!lastVersion) {
    throw new Error("Нет подтверждённой версии для удаления временного контакта");
  }
  const deletedCount = await client.contacts.delete(itemId, {
    versionToCheck: lastVersion,
  });
  if (deletedCount !== 1) {
    throw new Error("Ожидалось удаление одного временного элемента, удалено: " + deletedCount);
  }
  console.log("Удалить временный контакт:", JSON.stringify({ deletedCount }));
  console.log("contacts: все шаги выполнены, временный элемент удалён — OK");
}

void main().catch((cause: unknown) => {
  console.error("contacts: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());

    // Пояснение предназначено для человека; optional-поле не заменяет category/effects для решений.
    console.error(cause.publicMessage ?? "Не удалось выполнить операцию с контактом.");
    if (cause.category === TorrowSdkErrorCategory.VersionConflict) {
      console.error("Контакт изменился: прочитайте новое состояние и заново примите решение.");
    }
    if (cause.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error("Исход записи неизвестен: отдельно прочитайте контакт перед повтором или удалением.");
    }
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }

  // Retry и cleanup не запускаются автоматически после конфликта/Unknown: состояние временного контакта требует проверки приложением.
  process.exitCode = 1;
});
