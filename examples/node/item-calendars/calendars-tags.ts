/**
 * Теги временного календаря: чтение → установка → полная замена → очистка → удаление.
 * @exampleMutates true
 * Сессия — через общий auth helper; все предметные данные создаются внутри сценария.
 */
import assert from "node:assert/strict";
import { type CalendarItemForCreateOrUpdate, TorrowSdkError } from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

// tags отсутствует в обычном create/update: для него есть отдельный updateTags.
const createDraft: CalendarItemForCreateOrUpdate = { name: "SDK tags: временный календарь" };
const initialTags: string[] = ["sdk-tags", "calendars-initial"];
const replacementTags: string[] = ["sdk-tags", "calendars-replacement"];
const emptyTags: string[] = [];

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/calendars-tags" });

  // Для примера выбираем первый доступный профиль; ID предметного элемента получим только из create.
  const profileId = (await client.user.profiles.list())[0]?.id;
  assert.ok(profileId, "Для временного элемента нужен профиль пользователя.");
  const created = await client.calendars.create(createDraft, { profileId });
  const itemId = created.id;
  assert.ok(itemId, "create не вернул ID временного элемента.");
  console.log("Создать временную карточку календаря:", JSON.stringify({ itemId }));

  // Проверяем Full отдельно: отсутствие tags само по себе ничего не говорит о правах на карточку.
  // Свежая meta.version относится к item и защищает изменение от конкурирующей записи.
  const before = await client.calendars.get(itemId);
  assert.equal(before.id, itemId);
  assert.equal(before.personalInfo?.itemContentType, "Full", "Нужна полная карточка календаря.");
  assert.ok(before.tags === undefined || before.tags.length === 0, "Новый элемент должен быть без тегов.");
  const initialVersion = before.meta?.version;
  assert.ok(typeof initialVersion === "number" && Number.isInteger(initialVersion) && initialVersion > 0);
  console.log(
    "Прочитать исходные теги:",
    JSON.stringify({ tags: before.tags, hasTags: Object.hasOwn(before, "tags") }),
  );

  // updateTags принимает весь массив string[]; запись выполняется отдельно от остальных полей карточки.
  // Ответ записи не заменяет независимый GET, поэтому после каждого изменения читаем фактические tags.
  await client.calendars.updateTags(itemId, initialTags, {
    versionToCheck: initialVersion,
    isNeedAnnouncement: false,
  });
  const tagged = await client.calendars.get(itemId);
  assert.equal(tagged.personalInfo?.itemContentType, "Full");

  // Сравниваем состав: порядок, в котором backend хранит теги, не важен для этого сценария.
  assert.deepEqual(tagged.tags?.slice().sort(), initialTags.slice().sort());
  const taggedVersion = tagged.meta?.version;
  assert.ok(typeof taggedVersion === "number" && Number.isInteger(taggedVersion) && taggedVersion > 0);
  console.log("Подтвердить установку тегов:", JSON.stringify({ tags: tagged.tags, version: taggedVersion }));

  // Полная замена сохраняет sdk-tags, убирает initial и добавляет replacement; автоматического merge нет.
  // Чтобы добавить один тег в приложении, сформируйте полный список на основе свежего item.tags ?? [].
  await client.calendars.updateTags(itemId, replacementTags, {
    versionToCheck: taggedVersion,
    isNeedAnnouncement: false,
  });
  const replaced = await client.calendars.get(itemId);
  assert.equal(replaced.personalInfo?.itemContentType, "Full");
  assert.deepEqual(replaced.tags?.slice().sort(), replacementTags.slice().sort());
  const replacedVersion = replaced.meta?.version;
  assert.ok(typeof replacedVersion === "number" && Number.isInteger(replacedVersion) && replacedVersion > 0);
  console.log("Подтвердить полную замену:", JSON.stringify({ tags: replaced.tags, version: replacedVersion }));

  // Очистка — явный [], а не null. Если сервер вернёт tags:null, SDK удалит optional-ключ.
  // Отсутствующий tags и явно возвращённый [] допустимы при чтении; ни один не означает отсутствие прав.
  await client.calendars.updateTags(itemId, emptyTags, {
    versionToCheck: replacedVersion,
    isNeedAnnouncement: false,
  });
  const cleared = await client.calendars.get(itemId);
  assert.equal(cleared.personalInfo?.itemContentType, "Full");
  assert.ok(cleared.tags === undefined || cleared.tags.length === 0, "Теги должны быть очищены.");
  const clearedVersion = cleared.meta?.version;
  assert.ok(typeof clearedVersion === "number" && Number.isInteger(clearedVersion) && clearedVersion > 0);
  console.log("Подтвердить очистку:", JSON.stringify({ tags: cleared.tags, hasTags: Object.hasOwn(cleared, "tags") }));

  // Удаляем только собственный подтверждённый элемент после всех проверок, с последней прочитанной версией.
  const deletedCount = await client.calendars.delete(itemId, {
    versionToCheck: clearedVersion,
    isNeedAnnouncement: false,
  });
  assert.equal(deletedCount, 1, "Ожидалось удаление одного временного элемента.");
  console.log("Удалить временный элемент:", JSON.stringify({ deletedCount }));
  console.log("calendars-tags: установка, замена и очистка подтверждены, временный элемент удалён — OK");
}

void main().catch((cause: unknown) => {
  console.error("calendars-tags: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    // Безопасная диагностика не раскрывает токены, исходные тела ответов и полный URL.
    console.error(cause.toJSON());
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }

  // Ошибка не доказывает отсутствия записи: до повтора или удаления требуется отдельная проверка состояния.
  console.error("Автоматического повтора и удаления после ошибки нет; проверьте состояние по выведенному itemId.");
  process.exitCode = 1;
});
