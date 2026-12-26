/**
 * Аватар контакта через `client.contacts.prepareAndUploadFiles` — создать с обрезанным аватаром → заменить фото → обрезать заново → снять.
 *
 * Фотографии `photos` — весь список в нужном порядке (все считаются картинками), аватар `image` — отдельная
 * копия первой фотографии или свои (обрезанные) байты `avatarSource`; оригинал остаётся в `photos`
 * (как в приложении Torrow). Обрезку пример не делает: вместо обрезанных байтов берётся другая картинка из `_shared`.
 *
 * После каждого шага пример сверяет байты `image` (`storage.getImageInfo`) и `photos` (`storage.getPhotoInfo`),
 * в конце удаляет контакт. Последний шаг отвечает на вопрос, очищает ли `patch` с `photos: []` список фотографий.
 *
 * Если байты загружает клиент (MCP-агент), см. `contacts-file-upload-urls.ts` (`prepareFileUploadUrls`).
 *
 * Сессия: `openExampleAuthSession` (`TorrowAuth.connect` / OTP) (см. `examples/node/_shared/README.md`).
 * @exampleMutates true
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import type { ContactItem, ContactItemForCreateOrUpdate, FileUploadSource, TorrowClient } from "@torrow/sdk-client";
import { assertFileInfoBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const BOT_NAME = "Bot.jpg";
const YELLOW_NAME = "Bot-yellow.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";

/** Литеральные поля контакта; `id`, `photos` и `image` добавляются из `prepareAndUploadFiles`. */
const contactDraft: ContactItemForCreateOrUpdate = {
  name: "SDK contacts-avatar",
  firstName: "SDK contacts-avatar",
};

const jpg = (body: Uint8Array, fileName: string): FileUploadSource => ({
  body,
  fileName,
  contentType: IMAGE_CONTENT_TYPE,
});

/** Сверяет единственную фотографию и аватар контакта с ожидаемыми байтами. */
async function assertContactMedia(
  client: TorrowClient,
  contact: ContactItem,
  expected: { photo: Uint8Array; image: Uint8Array },
  context: string,
): Promise<void> {
  const photoId = contact.photos?.[0]?.id;
  if (contact.photos?.length !== 1 || !photoId) {
    throw new Error(`${context}: ожидаем одну фотографию, получено ${contact.photos?.length ?? 0}`);
  }
  if (contact.image?.id === photoId) {
    throw new Error(`${context}: аватар должен быть отдельным файлом`);
  }
  await assertFileInfoBytes(
    await client.contacts.storage.getPhotoInfo(contact.id as string, photoId),
    expected.photo,
    `${context}/photo`,
  );
  await assertFileInfoBytes(
    await client.contacts.storage.getImageInfo(contact.id as string),
    expected.image,
    `${context}/image`,
  );
}

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/contacts-avatar" });

  // Байты «обрезанных» аватаров — другая картинка: так видно, что в image ушли именно они, а не копия фото.
  const botBytes = await readSharedAssetBytes(BOT_NAME);
  const yellowBytes = await readSharedAssetBytes(YELLOW_NAME);
  const botCroppedBytes = yellowBytes;
  const yellowCroppedBytes = botBytes;

  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // 1. Id контакта нужен до create: файлы загружаются в puturl именно этого контакта.
  const contactId = client.contacts.generateId(profileId);
  let contactCreated = false;

  try {
    // 2. Создать: оригинал — в photos[0], аватар — «обрезанная» копия из avatarSource.
    const created = await client.contacts.prepareAndUploadFiles(contactId, [jpg(botBytes, BOT_NAME)], {
      avatarSource: jpg(botCroppedBytes, "Bot-cropped.jpg"),
    });
    if (created.photos.length !== 1 || !created.image) {
      throw new Error("prepareAndUploadFiles(create): ожидаем одну фотографию и аватар");
    }
    await client.contacts.create({ ...contactDraft, id: contactId, ...created }, { profileId });
    contactCreated = true;
    let current = await client.contacts.get(contactId);
    console.log("create:", JSON.stringify(summarizeExampleResult(current)));
    await assertContactMedia(client, current, { photo: botBytes, image: botCroppedBytes }, "contacts-avatar/create");

    // 3. Заменить: новая фотография вместо старой → аватар — копия новой фотографии.
    const replaced = await client.contacts.prepareAndUploadFiles(contactId, [jpg(yellowBytes, YELLOW_NAME)], {
      current,
    });
    if (!replaced.image || replaced.image.id === current.image?.id) {
      throw new Error("prepareAndUploadFiles(replace): ожидаем новую копию аватара");
    }
    await client.contacts.patch(contactId, replaced);
    current = await client.contacts.get(contactId);
    await assertContactMedia(client, current, { photo: yellowBytes, image: yellowBytes }, "contacts-avatar/replace");

    // 4. Обрезать заново: список тот же (current.photos), меняется только image.
    const photoIdBeforeRecrop = current.photos?.[0]?.id;
    const recropped = await client.contacts.prepareAndUploadFiles(contactId, current.photos ?? [], {
      current,
      avatarSource: jpg(yellowCroppedBytes, "Bot-yellow-cropped.jpg"),
    });
    if (recropped.photos[0]?.id !== photoIdBeforeRecrop || !recropped.image) {
      throw new Error("prepareAndUploadFiles(recrop): список фотографий не должен меняться, аватар — должен");
    }
    await client.contacts.patch(contactId, recropped);
    current = await client.contacts.get(contactId);
    if (current.photos?.[0]?.id !== photoIdBeforeRecrop) {
      throw new Error("contacts-avatar/recrop: фотография сменилась");
    }
    await assertContactMedia(
      client,
      current,
      { photo: yellowBytes, image: yellowCroppedBytes },
      "contacts-avatar/recrop",
    );

    // 5. Снять: пустой набор → { photos: [], image: null }. Проверяем, что patch с photos: [] очищает список.
    const removed = await client.contacts.prepareAndUploadFiles(contactId, null, { current });
    if (removed.photos.length !== 0 || removed.image !== null) {
      throw new Error("prepareAndUploadFiles(remove): ожидаем { photos: [], image: null }");
    }
    await client.contacts.patch(contactId, removed);
    current = await client.contacts.get(contactId);
    if ((current.photos ?? []).length !== 0) {
      throw new Error(`contacts-avatar/remove: patch photos: [] не очистил список (${current.photos?.length})`);
    }
    if ((await client.contacts.storage.getImageInfo(contactId)) !== null) {
      throw new Error("contacts-avatar/remove: аватар не снят");
    }
    console.log(
      `contacts-avatar/remove: patch photos: [] очищает список — OK (get photos ${current.photos === undefined ? "отсутствует" : JSON.stringify(current.photos)}), image null — OK`,
    );
  } finally {
    if (contactCreated) {
      try {
        const deletedCount = await client.contacts.delete(contactId);
        console.log(`cleanup delete: removed ${deletedCount} item(s)`);
      } catch (error) {
        console.error(`cleanup contact ${contactId}:`, error);
      }
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
