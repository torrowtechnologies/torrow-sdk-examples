/**
 * Живая приёмка картинок: шаблон → три карты, root patch, замена/очистка и сохранность bytes.
 * Создаёт только свои временные данные; signed URLs и полные DTO не выводятся.
 * @exampleMutates true
 */
import {
  ItemPatchEffectStep,
  TorrowSdkEffectState,
  LoyaltyCardUpdateNonKeyInformation,
  LoyaltyCardUpdateKeyInformation,
  InformationFieldType,
  LoyaltyCardIssueType,
  AnyoneAccess,
  TorrowSdkError,
  TorrowSdkOperation,
  type FileInfo,
  type LoyaltyCardItem,
  type LoyaltyCardSubscriptionPatch,
  type LoyaltySystemItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { assertBytesEqual, downloadBytes, readSharedAssetBytes } from "../_shared/file-utils.js";

const SYSTEM_DRAFT: LoyaltySystemItemForCreateOrUpdate = {
  name: "SDK live card images (temp)",
  loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
  loyaltyCardAnyoneAccess: AnyoneAccess.Read,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyAllowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyAllowed,
  initialSubscription: { name: "SDK initial subscription" },
};
const FILE_NAME = "Bot.jpg";
const REPLACEMENT_NAME = "Bot-yellow.jpg";

/** Только безопасные сообщения сценария, без URL и серверных тел. */
class ImageAcceptanceError extends Error {}
function check(value: unknown, message: string): asserts value {
  if (!value) {
    throw new ImageAcceptanceError(message);
  }
}
/** Пример заменяет список целиком: сохраняем идентичность и все поля, image ограничиваем file ID. */
function copySubscriptions(item: LoyaltyCardItem): LoyaltyCardSubscriptionPatch[] {
  return (item.subscriptions ?? []).map((subscription) => {
    check(subscription.subscriptionId, "Нет ID существующей подписки");

    return {
      ...subscription,
      subscriptionId: subscription.subscriptionId,
      image: subscription.image?.id ? { id: subscription.image.id } : null,
    };
  });
}
/** Свежие metadata и скачивание проверяются независимо от ответа PUT. */
async function verifyImage(info: FileInfo | null, fileId: string, bytes: Uint8Array, label: string): Promise<void> {
  check(info?.id === fileId && info.url, `${label}: отсутствуют ожидаемые metadata`);
  assertBytesEqual(bytes, await downloadBytes(info.url), label);
}

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/loyalty-cards-patch-images" });
  const profileId = (await client.user.profiles.list())[0]?.id;
  check(profileId, "Нужен профиль текущего пользователя");
  const bytes = await readSharedAssetBytes(FILE_NAME);
  const replacementBytes = await readSharedAssetBytes(REPLACEMENT_NAME);
  const preparedSystemId = client.loyalty.systems.generateId(profileId);
  const cardIds: string[] = [];
  const contactIds: string[] = [];
  let systemId: string | undefined;
  let uncertainWrite = false;
  let primaryFailure: unknown;
  let failed = false;
  let stage = "Подготовка";
  console.log("Проверяемые временные данные:", JSON.stringify({ systemId: preparedSystemId }));
  try {
    // ID программы известен до отправки: при потерянном create ACK его можно отдельно проверить.
    uncertainWrite = true;
    const system = await client.loyalty.systems.create({ ...SYSTEM_DRAFT, id: preparedSystemId }, { profileId });
    check(system.id === preparedSystemId, "Не подтверждён ID созданной программы");
    systemId = system.id;
    uncertainWrite = false;

    // Аватар программы и картинка шаблона — разные File IDs и разные байты. Аватар (он же аватар карт)
    // готовит prepareAndUploadFiles по текущей программе; шаблон подписки — не аватар, его грузит storage.uploadImage.
    const systemBeforeImages = await client.loyalty.systems.get(systemId);
    uncertainWrite = true;
    const templateImage = await client.loyalty.systems.storage.uploadImage(systemId, {
      body: bytes,
      fileName: FILE_NAME,
      contentType: "image/jpeg",
    });
    const avatarFiles = await client.loyalty.systems.prepareAndUploadFiles(
      systemId,
      { body: replacementBytes, fileName: REPLACEMENT_NAME, contentType: "image/jpeg" },
      { current: systemBeforeImages },
    );
    await client.loyalty.systems.patch(systemId, {
      ...avatarFiles,
      initialSubscription: { ...SYSTEM_DRAFT.initialSubscription, image: templateImage },
    });
    uncertainWrite = false;
    const template = await client.loyalty.systems.storage.getInitialSubscriptionImageInfo(systemId);
    const avatar = await client.loyalty.systems.storage.getImageInfo(systemId);
    check(template?.id && avatar?.id && template.id !== avatar.id, "Нужны различные metadata шаблона и аватара");
    const actualTemplateId = template.id;
    const actualAvatarId = avatar.id;
    await verifyImage(template, actualTemplateId, bytes, "Шаблон до выпуска");
    await verifyImage(avatar, actualAvatarId, replacementBytes, "Аватар до выпуска");

    // A используется для замены картинки, B — удаления подписки, C остаётся независимым наблюдателем.
    const subscriptionIds: string[] = [];
    const initialImageIds: string[] = [];
    for (const holder of ["SDK image A", "SDK image B", "SDK image C"]) {
      uncertainWrite = true;
      const issued = await client.loyalty.systems.createLoyaltyCard(systemId, {
        profileId,
        contactInformation: { fields: [{ participationFieldType: InformationFieldType.FullName, value: holder }] },
      });
      check(issued.id, "Выпуск карты не вернул ID");
      cardIds.push(issued.id);
      uncertainWrite = false;
      const read = await client.loyalty.cards.get(issued.id, {
        includeBalance: false,
        includeChildItemStats: false,
      });
      const subscription = read.subscriptions?.[0];
      check(
        read.loyaltySystemId === systemId &&
          read.subscriptions?.length === 1 &&
          subscription?.subscriptionId &&
          subscription.image?.id,
        "Начальная подписка не подтверждена",
      );
      check(read.contactId, "Нет автоматически созданного контакта карты");
      contactIds.push(read.contactId);
      subscriptionIds.push(subscription.subscriptionId);
      initialImageIds.push(subscription.image.id);
      await verifyImage(
        await client.loyalty.cards.storage.getSubscriptionImageInfo(issued.id, subscription.subscriptionId),
        subscription.image.id,
        bytes,
        holder,
      );
      await verifyImage(
        await client.loyalty.cards.storage.getImageInfo(issued.id),
        actualAvatarId,
        replacementBytes,
        "Наследование аватара",
      );
    }
    const [a, b, c] = cardIds;
    const [subA, subB, subC] = subscriptionIds;
    check(a && b && c && subA && subB && subC, "Нет трёх подтверждённых карт/подписок");
    console.log(
      "Начальные связи и bytes: OK",
      JSON.stringify({
        cardIds,
        templateFileId: actualTemplateId,
        subscriptionFileIds: initialImageIds,
        sharedWithTemplate: initialImageIds.map((id) => id === actualTemplateId),
      }),
    );

    stage = "Root patch другого поля сохраняет картинки";
    uncertainWrite = true;
    await client.loyalty.cards.patch(a, { expiredDate: new Date("2030-01-01T00:00:00.000Z") });
    uncertainWrite = false;
    await verifyImage(
      await client.loyalty.cards.storage.getSubscriptionImageInfo(a, subA),
      initialImageIds[0]!,
      bytes,
      stage,
    );
    await verifyImage(await client.loyalty.cards.storage.getImageInfo(a), actualAvatarId, replacementBytes, stage);
    console.log(`${stage}: OK`);

    stage = "Nested rename сохраняет file ID и bytes";
    const beforeRename = await client.loyalty.cards.get(a);
    check(beforeRename.meta?.version, "Нет версии для nested rename");
    const renamed = copySubscriptions(beforeRename).map((subscription) => ({
      ...subscription,
      name: "SDK renamed subscription",
    }));
    uncertainWrite = true;
    await client.loyalty.cards.patch(a, { subscriptions: renamed }, { versionToCheck: beforeRename.meta?.version });
    uncertainWrite = false;
    await verifyImage(
      await client.loyalty.cards.storage.getSubscriptionImageInfo(a, subA),
      initialImageIds[0]!,
      bytes,
      stage,
    );
    console.log(`${stage}: OK`);

    stage = "Замена картинки A сохраняет шаблон и B/C";

    // Картинка подписки карты грузится в puturl самой карты: при patch сервер прикрепит файл к карте A,
    // а общий файл шаблона программы у карт B/C останется нетронутым.
    uncertainWrite = true;
    const { id: replacementId } = await client.loyalty.cards.storage.uploadSubscriptionImage(a, {
      body: replacementBytes,
      fileName: REPLACEMENT_NAME,
      contentType: "image/jpeg",
    });
    const replacementSnapshot = await client.loyalty.cards.get(a);
    check(replacementSnapshot.meta?.version, "Нет версии для замены картинки");
    const replaced = await client.loyalty.cards.patch(
      a,
      {
        subscriptions: copySubscriptions(replacementSnapshot).map((subscription) => ({
          ...subscription,
          image: { id: replacementId },
        })),
      },
      { versionToCheck: replacementSnapshot.meta?.version },
    );
    uncertainWrite = false;
    const actualReplacementId = replaced.item.subscriptions?.[0]?.image?.id;
    check(actualReplacementId, "ACK не подтвердил новую картинку");
    await verifyImage(
      await client.loyalty.cards.storage.getSubscriptionImageInfo(a, subA),
      actualReplacementId,
      replacementBytes,
      "Новая картинка A",
    );

    // Все три независимых чтения выполняются даже при потере metadata одного соседа.
    const retention = await Promise.allSettled([
      client.loyalty.systems.storage
        .getInitialSubscriptionImageInfo(systemId)
        .then((info) => verifyImage(info, actualTemplateId, bytes, "Шаблон после замены A")),
      client.loyalty.cards.storage
        .getSubscriptionImageInfo(b, subB)
        .then((info) => verifyImage(info, initialImageIds[1]!, bytes, "B после замены A")),
      client.loyalty.cards.storage
        .getSubscriptionImageInfo(c, subC)
        .then((info) => verifyImage(info, initialImageIds[2]!, bytes, "C после замены A")),
    ]);
    console.log(
      "Сохранность после замены A:",
      JSON.stringify({ template: retention[0]?.status, cardB: retention[1]?.status, cardC: retention[2]?.status }),
    );
    check(
      retention.every((result) => result.status === "fulfilled"),
      "Замена A повредила картинку шаблона или B/C",
    );
    console.log(`${stage}: OK`);

    stage = "Снятие картинки A сохраняет подписку и соседей";
    const beforeClear = await client.loyalty.cards.get(a);
    uncertainWrite = true;
    await client.loyalty.cards.patch(a, {
      subscriptions: copySubscriptions(beforeClear).map((subscription) => ({ ...subscription, image: null })),
    });
    uncertainWrite = false;
    check((await client.loyalty.cards.storage.getSubscriptionImageInfo(a, subA)) === null, "Картинка A не снята");
    check(
      (await client.loyalty.cards.get(a)).subscriptions?.[0]?.subscriptionId === subA,
      "Очистка картинки удалила подписку",
    );
    await verifyImage(
      await client.loyalty.systems.storage.getInitialSubscriptionImageInfo(systemId),
      actualTemplateId,
      bytes,
      "Шаблон после clear A",
    );
    console.log(`${stage}: OK`);

    stage = "Удаление подписки B сохраняет шаблон и C";
    uncertainWrite = true;
    await client.loyalty.cards.patch(b, { subscriptions: [] });
    uncertainWrite = false;
    check(!(await client.loyalty.cards.get(b)).subscriptions?.length, "Подписки B не очищены");
    await verifyImage(
      await client.loyalty.systems.storage.getInitialSubscriptionImageInfo(systemId),
      actualTemplateId,
      bytes,
      "Шаблон после удаления B",
    );
    await verifyImage(
      await client.loyalty.cards.storage.getSubscriptionImageInfo(c, subC),
      initialImageIds[2]!,
      bytes,
      "C после удаления B",
    );
    console.log(`${stage}: OK`);

    // Снимаем только аватар своей программы: карты перестают его показывать, шаблон подписки остаётся.
    stage = "Снятие аватара программы снимает аватар карт";

    // Пустой набор при существующем аватаре программы даёт { image: null }.
    const removeAvatar = await client.loyalty.systems.prepareAndUploadFiles(systemId, null, {
      current: await client.loyalty.systems.get(systemId),
    });
    check(removeAvatar.image === null, "prepareAndUploadFiles(null) должен снять аватар программы");
    uncertainWrite = true;
    await client.loyalty.systems.patch(systemId, removeAvatar);
    uncertainWrite = false;
    check((await client.loyalty.cards.storage.getImageInfo(a)) === null, "У A должен исчезнуть аватар программы");
    check((await client.loyalty.cards.storage.getImageInfo(c)) === null, "У C должен исчезнуть аватар программы");
    await verifyImage(
      await client.loyalty.systems.storage.getInitialSubscriptionImageInfo(systemId),
      actualTemplateId,
      bytes,
      "Шаблон независим от аватара",
    );
    console.log(`${stage}: OK`);
  } catch (cause: unknown) {
    // Доказанный отказ root PUT не является Unknown; cleanup своих данных использует новые GET/версии.
    if (
      cause instanceof TorrowSdkError &&
      cause.operation === TorrowSdkOperation.LoyaltyCardsPatch &&
      cause.getEffectState(ItemPatchEffectStep.Write) === TorrowSdkEffectState.NotApplied
    ) {
      uncertainWrite = false;
    }
    failed = true;
    primaryFailure = cause;
    console.error("Этап проверки не пройден:", stage);
  }

  // После known assertion failure cleanup допустим; после неподтверждённой записи цепочку останавливаем.
  if (uncertainWrite) {
    console.error(
      "Исход записи не подтверждён; retry/delete не выполняются:",
      JSON.stringify({ systemId: systemId ?? preparedSystemId, cardIds, contactIds }),
    );
  } else if (systemId) {
    try {
      for (const cardId of [...cardIds].reverse()) {
        const current = await client.loyalty.cards.get(cardId);
        check(current.meta?.version, "Нет версии карты для cleanup");
        uncertainWrite = true;
        const count = await client.loyalty.cards.delete(cardId, {
          cascade: true,
          withPinnedItems: false,
          versionToCheck: current.meta.version,
        });
        check(count >= 1, "Удаление карты не подтверждено");
        uncertainWrite = false;
      }

      // Выпуск карты создал отдельные Contact; каскад удаления карты не обещает их удалить.
      for (const contactId of contactIds) {
        const contact = await client.contacts.get(contactId);
        check(contact.id === contactId && contact.meta?.version, "Нет версии своего временного контакта");
        uncertainWrite = true;
        check(
          (await client.contacts.delete(contactId, {
            versionToCheck: contact.meta.version,
          })) >= 1,
          "Удаление временного контакта не подтверждено",
        );
        uncertainWrite = false;
      }
      const current = await client.loyalty.systems.get(systemId);
      check(current.meta?.version, "Нет версии программы для cleanup");
      uncertainWrite = true;
      check(
        (await client.loyalty.systems.delete(systemId, {
          cascade: true,
          withPinnedItems: false,
          versionToCheck: current.meta.version,
        })) >= 1,
        "Удаление программы не подтверждено",
      );
      uncertainWrite = false;
      console.log("Временные карты и программа удалены: OK");
    } catch (cause: unknown) {
      console.error("Cleanup остановлен без повторов:", JSON.stringify({ systemId, cardIds, contactIds }));
      if (!failed) {
        failed = true;
        primaryFailure = cause;
      }
    }
  }
  if (failed) {
    throw primaryFailure;
  }
  check(!uncertainWrite, "Cleanup не подтверждён");
  console.log("loyalty-cards-patch-images: metadata, bytes, shared/template, аватар программы и cleanup — OK");
}
void main().catch((cause: unknown) => {
  console.error("loyalty-cards-patch-images — FAILED");
  console.error(
    cause instanceof TorrowSdkError
      ? cause.toJSON()
      : cause instanceof ImageAcceptanceError
        ? cause.message
        : "Не пройдена проверка сети/байтов; смотрите последний этап",
  );
  process.exitCode = 1;
});
