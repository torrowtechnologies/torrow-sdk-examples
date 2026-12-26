/**
 * Создание контакта с телом «как в форме приложения Torrow», но только полями из **`ContactItemForCreateOrUpdate`**
 * (без `meta`, `personalInfo`, `contactProperties`, `groupInfo`, `publicityType`, `searchMode`, `anyoneAccess`,
 * полей Профиля `profileType` / `profileProperties` / `hasTimetable`, `tags`, … — см. **`TorrowItemKeysExcludedFromItemWriteBody`**;
 * для Профиля — **`UserProfileItemForAdd`** и **`client.user.profiles.create`**),
 * с **`Bot.jpg`** через **`client.contacts.prepareAndUploadFiles`**: фото уходит в **`photos`**, а аватар **`image`** — отдельная копия первой фотографии.
 * В **`addresses`** / **`communications`** / **`dates`** первый `rid` не задаём — **`contacts.create`** подставляет его сам;
 * второй заранее создаём через `generateRid()`, чтобы показать стабильную идентичность.
 * Затем `get` и рекурсивная сверка через **`assertExampleSavedMatchesServer`** +
 * **`exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid`** (`_shared`).
 *
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**). **`profileId`** — query к `create` из `profiles.list`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { CommunicationType, type ContactItemForCreateOrUpdate, Gender, generateRid } from "@torrow/sdk-client";
import {
  assertExampleSavedMatchesServer,
  exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid,
} from "../_shared/assert-example-data.js";
import { assertFileInfoBytes, readSharedAssetBytes } from "../_shared/file-utils.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";
import { assertGeneratedRid, assertPreservedRid, assertRidWasNotAdded } from "../_shared/assert-rid.js";

/** Имя файла в `examples/node/_shared/`. */
const IMAGE_NAME = "Bot.jpg";
const IMAGE_CONTENT_TYPE = "image/jpeg";
const explicitAddressRid = generateRid();
const explicitCommunicationRid = generateRid();
const explicitDateRid = generateRid();

/** Расширенное тело create (адреса, связи, визитка) — без `id`, `image`, `photos`; их добавляем в `main` из prepareAndUploadFiles. */
function buildContactExtended(): ContactItemForCreateOrUpdate {
  return {
    name: "Сидоров Иван Петрович (SDK example)",
    firstName: "Иван",
    lastName: "Сидоров",
    middleName: "Петрович (SDK example)",
    company: "Ромашка (SDK example)",
    position: "генеральный директор",
    description: "Пример описания",
    birthday: new Date("1990-05-20T21:00:00.000Z"),
    gender: Gender.Male,
    addresses: [
      {
        addressName: "main",
        block: "корп. А",
        cityId: 1,
        countryId: 643,
        door: "1",
        index: "123456",
        room: "12",
        street: "Абратский переулок",
        addressString: "Москва, Абратский переулок, д.7",
        location: [55.751244, 37.618423],
        order: 0,
      },
      {
        rid: explicitAddressRid,
        addressName: "office",
        block: "Б",
        cityId: 2,
        countryId: 643,
        door: "2",
        index: "190000",
        room: "405",
        street: "Невский проспект",
        addressString: "Санкт-Петербург, Невский проспект, д.28",
        location: [59.93428, 30.335098],
        order: 1,
      },
    ],
    communications: [
      {
        name: "mobile",
        type: CommunicationType.Phone,
        value: "+7(911)911-91-91",
        valueForSearch: "79119119191",
        order: 0,
      },
      {
        rid: explicitCommunicationRid,
        name: "site",
        type: CommunicationType.WebSite,
        value: "http://website.ru",
        valueForSearch: "http://website.ru",
        order: 1,
      },
      {
        name: "main",
        type: CommunicationType.Email,
        value: "sample@mail.ru",
        valueForSearch: "sample@mail.ru",
        order: 2,
      },
      {
        name: "max",
        type: CommunicationType.Max,
        value: "@max-name",
        valueForSearch: "@max-name",
        order: 3,
      },
      {
        name: "telegram",
        type: CommunicationType.Telegram,
        value: "@telegram-name",
        valueForSearch: "@telegram-name",
        order: 4,
      },
    ],
    dates: [
      {
        date: new Date("2026-05-20T21:00:00.000Z"),
        name: "birthday",
        needsReminder: false,
        order: 0,
      },
      {
        rid: explicitDateRid,
        date: new Date("2026-06-01T09:00:00.000Z"),
        name: "contract-renewal",
        needsReminder: true,
        order: 1,
      },
    ],
    visitCard: {
      fields: [
        {
          number: 0,
          value: "Сидоров Иван Петрович (SDK example)",
          expression: JSON.stringify({ type: "FullName" }),
        },
        {
          number: 1,
          value: "Ромашка (SDK example), генеральный директор",
          expression: JSON.stringify({ type: "OrganizationPosition" }),
        },
        {
          number: 2,
          value: "Пример описания",
          expression: JSON.stringify({ type: "Description" }),
        },
      ],
    },
  };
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
    userAgent: "torrow-sdk-example/contacts-create-extended",
  });

  // 1. Локальный файл аватара.
  const imageBytes = await readSharedAssetBytes(IMAGE_NAME);

  // 2. Профиль — query `profileId` у create.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // 3. Id контакта — до create: файлы загружаются в puturl именно этого контакта.
  const contactId = client.contacts.generateId(profileId);

  // 4. prepareAndUploadFiles загружает Bot.jpg в photos и отдельную копию в image; контакт он не сохраняет.
  // Если create ниже не удастся, загруженные файлы останутся непривязанными (SDK их не удаляет).
  const media = await client.contacts.prepareAndUploadFiles(contactId, {
    body: imageBytes,
    fileName: IMAGE_NAME,
    contentType: IMAGE_CONTENT_TYPE,
  });
  const photoId = media.photos[0]?.id;
  if (!photoId || !media.image) {
    throw new Error("prepareAndUploadFiles: ожидаем одну фотографию и копию аватара");
  }
  console.log("prepareAndUploadFiles:", JSON.stringify(media));

  // 5. Create: расширенные поля + id + фрагмент { photos, image }.
  const draft: ContactItemForCreateOrUpdate = {
    ...buildContactExtended(),
    id: contactId,
    ...media,
  };
  const created = await client.contacts.create(draft, { profileId });
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  // 6. Прочитать контакт и сверить отправленное тело с get.
  const read = await client.contacts.get(contactId);
  console.log("get:", JSON.stringify(summarizeExampleResult(read)));

  assertExampleSavedMatchesServer(
    draft,
    read,
    [exampleSavedRoundTripCheckDraftSubtreeIgnoringMetaAndRid({ subtreeContext: "contacts-create-extended" })],
    "contacts-create-extended",
  );

  // В каждой контактной структуре первый RID создаёт фасад, второй заранее задаёт клиент для стабильного повтора.
  assertGeneratedRid(read.addresses?.[0]?.rid, "contact.addresses[0]");
  assertPreservedRid(read.addresses?.[1]?.rid, explicitAddressRid, "contact.addresses[1]");
  assertGeneratedRid(read.communications?.[0]?.rid, "contact.communications[0]");
  assertPreservedRid(read.communications?.[1]?.rid, explicitCommunicationRid, "contact.communications[1]");
  assertGeneratedRid(read.dates?.[0]?.rid, "contact.dates[0]");
  assertPreservedRid(read.dates?.[1]?.rid, explicitDateRid, "contact.dates[1]");
  assertRidWasNotAdded(draft.addresses?.[0]?.rid, "contact draft.addresses[0]");
  assertRidWasNotAdded(draft.communications?.[0]?.rid, "contact draft.communications[0]");
  assertRidWasNotAdded(draft.dates?.[0]?.rid, "contact draft.dates[0]");
  console.log("RID адресов, каналов связи и памятных дат: automatic + explicit — OK");

  // 7. Скачать image и photo, сравнить байты с исходником.
  await assertFileInfoBytes(
    await client.contacts.storage.getImageInfo(contactId),
    imageBytes,
    "contacts-create-extended/image-upload-vs-download",
  );
  await assertFileInfoBytes(
    await client.contacts.storage.getPhotoInfo(contactId, photoId),
    imageBytes,
    "contacts-create-extended/photo-upload-vs-download",
  );

  console.log("Поля после create совпадают с ответом get (рекурсивно по поддереву draft).");

  // 8. Удаление созданного контакта (без рекурсии и без прикреплённых вложенных элементов).
  const deletedCount = await client.contacts.delete(contactId);
  console.log(`cleanup delete: removed ${deletedCount} item(s)`);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
