/**
 * Реальная гонка: два Full GET завершаются до двух PUT с одинаковой item version.
 * Ровно один writer побеждает; независимое чтение и скачивание проверяют результат.
 * @exampleMutates true
 */
import {
  LoyaltyCardUpdateNonKeyInformation,
  LoyaltyCardUpdateKeyInformation,
  InformationFieldType,
  ItemPatchEffectStep,
  LoyaltyCardIssueType,
  AnyoneAccess,
  TorrowClient,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  TorrowSdkEffectState,
  type LoyaltyCardItemPatch,
  type LoyaltySystemItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { assertBytesEqual, downloadBytes, readSharedAssetBytes } from "../_shared/file-utils.js";

const SYSTEM_DRAFT: LoyaltySystemItemForCreateOrUpdate = {
  name: "SDK live card CAS (temp)",
  loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
  loyaltyCardAnyoneAccess: AnyoneAccess.Read,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyAllowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyAllowed,

  // Не задаём близкое истечение: фоновые уведомления не должны быть третьим writer в CAS-гонке.
  initialSubscription: { name: "CAS retained subscription" },
};
const WRITERS: readonly LoyaltyCardItemPatch[] = [
  {
    contactInformation: {
      fields: [{ participationFieldType: InformationFieldType.FullName, value: "SDK writer A" }],
    },
  },
  {
    contactInformation: {
      fields: [{ participationFieldType: InformationFieldType.FullName, value: "SDK writer B" }],
    },
  },
];
const FILE_NAME = "Bot.jpg";

/** Сообщения примера не содержат секреты/URL/серверные DTO. */
class CasAcceptanceError extends Error {}
function check(value: unknown, message: string): asserts value {
  if (!value) {
    throw new CasAcceptanceError(message);
  }
}
function isCasRefusal(cause: unknown): cause is TorrowSdkError {
  return (
    cause instanceof TorrowSdkError &&
    cause.category === TorrowSdkErrorCategory.VersionConflict &&
    cause.getEffectState(ItemPatchEffectStep.Write) === TorrowSdkEffectState.NotApplied
  );
}

async function main(): Promise<void> {
  const { client, session } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/loyalty-cards-patch-cas" });
  const profileId = (await client.user.profiles.list())[0]?.id;
  check(profileId, "Нужен профиль текущего пользователя");
  const bytes = await readSharedAssetBytes(FILE_NAME);
  const preparedSystemId = client.loyalty.systems.generateId(profileId);
  let systemId: string | undefined;
  let cardId: string | undefined;
  let contactId: string | undefined;
  let uncertainWrite = false;
  let failed = false;
  let primaryFailure: unknown;
  let stage = "Подготовка";
  console.log("Проверяемые временные данные:", JSON.stringify({ systemId: preparedSystemId }));
  try {
    uncertainWrite = true;
    const system = await client.loyalty.systems.create({ ...SYSTEM_DRAFT, id: preparedSystemId }, { profileId });
    check(system.id === preparedSystemId, "Не подтверждён ID программы");
    systemId = system.id;
    uncertainWrite = false;
    uncertainWrite = true;

    // Картинка шаблона подписки — не аватар программы (prepareAndUploadFiles её не готовит): загружаем
    // storage.uploadImage в puturl этой программы и передаём { id } в initialSubscription.
    const subscriptionImage = await client.loyalty.systems.storage.uploadImage(systemId, {
      body: bytes,
      fileName: FILE_NAME,
      contentType: "image/jpeg",
    });
    await client.loyalty.systems.patch(systemId, {
      initialSubscription: { ...SYSTEM_DRAFT.initialSubscription, image: subscriptionImage },
    });
    const issued = await client.loyalty.systems.createLoyaltyCard(systemId, {
      profileId,
      contactInformation: {
        fields: [{ participationFieldType: InformationFieldType.FullName, value: "SDK initial holder" }],
      },
    });
    check(issued.id, "Нет подтверждённого ID карты");
    cardId = issued.id;
    uncertainWrite = false;
    const before = await client.loyalty.cards.get(cardId);
    check(before.contactId, "Нет автоматически созданного контакта");
    contactId = before.contactId;
    const expectedVersion = before.meta?.version;
    const subscription = before.subscriptions?.[0];
    check(
      expectedVersion && subscription?.subscriptionId && subscription.image?.id,
      "Нет версии/подписки/изображения для гонки",
    );
    const subscriptionId = subscription.subscriptionId;
    const retainedFileId = subscription.image.id;
    console.log(
      "Карта и начальный снимок:",
      JSON.stringify({ cardId, contactId, version: expectedVersion, subscriptionId, retainedFileId }),
    );

    // Барьер приложения удерживает только реальные GET responses этой карты; PUT не повторяется.
    // Не читаем и не логируем Authorization. TokenSession остаётся владельцем refresh.
    stage = "Два PUT одной версии";
    let reads = 0;
    let puts = 0;
    const sentVersions: unknown[] = [];
    const readVersions: unknown[] = [];
    let releaseReads: (() => void) | undefined;
    let rejectReads: ((error: Error) => void) | undefined;
    const readGate = new Promise<void>((resolve, reject) => {
      releaseReads = resolve;
      rejectReads = reject;
    });
    const timeout = setTimeout(
      () => rejectReads?.(new CasAcceptanceError("Не получены оба GET для CAS барьера")),
      30_000,
    );
    const racingClient = new TorrowClient({
      userAgent: "torrow-sdk-example/loyalty-cards-patch-cas-race",
      getAccessToken: () => session.getAccessToken(),
      fetch: async (url, init) => {
        const method = init?.method ?? "GET";
        const path = new URL(String(url)).pathname;
        if (path === `/api/v1/loyaltycards/${cardId}` && method === "PUT") {
          puts++;

          // Сохраняем только CAS version; тела, токены и URL не попадают в evidence.
          const body: { meta?: { version?: unknown } } = JSON.parse(String(init?.body));
          sentVersions.push(body.meta?.version);
        }
        const response = await fetch(url, init);
        if (path === `/api/v1/loyaltycards/${cardId}` && method === "GET") {
          reads++;
          const snapshot: { meta?: { version?: unknown } } = await response.clone().json();
          readVersions.push(snapshot.meta?.version);
          if (reads === 2) {
            releaseReads?.();
          }
          await readGate;
        }

        return response;
      },
    });
    uncertainWrite = true;
    let outcomes: PromiseSettledResult<Awaited<ReturnType<typeof racingClient.loyalty.cards.patch>>>[];
    try {
      outcomes = await Promise.allSettled(
        WRITERS.map((fields) =>
          racingClient.loyalty.cards.patch(cardId!, fields, {
            versionToCheck: expectedVersion,
            signal: AbortSignal.timeout(45_000),
          }),
        ),
      );
    } finally {
      clearTimeout(timeout);
    }

    // Unknown не превращается в неуспех записи: сохраняем ID и останавливаем cleanup.
    if (outcomes.every((outcome) => outcome.status === "fulfilled" || isCasRefusal(outcome.reason))) {
      uncertainWrite = false;
    }
    const raceReadback = await client.loyalty.cards.get(cardId);
    console.log(
      "Наблюдаемый результат CAS:",
      JSON.stringify({
        reads,
        puts,
        sentVersions,
        readVersions,
        outcomes: outcomes.map((outcome) =>
          outcome.status === "fulfilled"
            ? { status: outcome.status, changed: outcome.value.changed, version: outcome.value.item.meta?.version }
            : {
                status: outcome.status,
                error: outcome.reason instanceof TorrowSdkError ? outcome.reason.toJSON() : "unclassified",
              },
        ),
        storedVersion: raceReadback.meta?.version,
      }),
    );
    check(
      reads === 2 && puts === 2 && sentVersions.every((version) => version === expectedVersion),
      "Не доказаны два реальных PUT одной версии",
    );
    const winners = outcomes.flatMap((outcome, index) =>
      outcome.status === "fulfilled" ? [{ result: outcome.value, index }] : [],
    );
    const losers = outcomes.filter((outcome) => outcome.status === "rejected");
    check(
      winners.length === 1 && losers.length === 1 && losers[0]?.status === "rejected" && isCasRefusal(losers[0].reason),
      "Ожидались один ACK и один CAS отказ",
    );
    check(winners[0]?.result.changed, "Победившая запись должна выполнять PUT");
    const winner = winners[0];
    check(winner, "Нет победившего writer");
    const expectedHolder = WRITERS[winner.index]?.contactInformation?.fields[0]?.value;

    stage = "Контрольное чтение победителя и bytes";
    const after = await client.loyalty.cards.get(cardId);
    check(after.contactInformation?.fields?.[0]?.value === expectedHolder, "Состояние не соответствует победителю");
    const acknowledgedVersion = winner.result.item.meta?.version;
    check(acknowledgedVersion === expectedVersion + 1, "ACK не подтверждает переход CAS версии победившего PUT");
    check(
      after.meta?.version && after.meta.version >= acknowledgedVersion,
      "Контрольное чтение старше подтверждённого ACK",
    );
    check(after.subscriptions?.[0]?.subscriptionId === subscriptionId, "Потеряна сохранённая подписка");
    const image = await client.loyalty.cards.storage.getSubscriptionImageInfo(cardId, subscriptionId);
    check(image?.id === retainedFileId && image.url, "Потеряны metadata картинки подписки");
    assertBytesEqual(bytes, await downloadBytes(image.url), "Картинка после CAS гонки");
    const template = await client.loyalty.systems.storage.getInitialSubscriptionImageInfo(systemId);
    check(template?.url, "Потеряна картинка шаблона");
    assertBytesEqual(bytes, await downloadBytes(template.url), "Шаблон после CAS гонки");
    console.log(
      "Реальная CAS гонка: OK",
      JSON.stringify({
        reads,
        puts,
        sentVersions,
        winner: winner.index,
        version: after.meta.version,
        bytesVerified: true,
      }),
    );

    // Повтор со старой внешней версией отвергается уже перед новым PUT; это отдельный контракт SDK.
    try {
      await client.loyalty.cards.patch(cardId, WRITERS[0]!, { versionToCheck: expectedVersion });
      throw new CasAcceptanceError("Устаревшая версия неожиданно принята");
    } catch (cause: unknown) {
      if (!isCasRefusal(cause)) {
        throw cause;
      }
    }
    console.log("Устаревшая версия после гонки: OK");
  } catch (cause: unknown) {
    failed = true;
    primaryFailure = cause;
    console.error("Этап проверки не пройден:", stage);
  }

  // Удаляем только подтверждённые временные элементы; свежие версии защищают cleanup.
  if (uncertainWrite) {
    console.error(
      "Исход записи не подтверждён, cleanup/retry запрещён:",
      JSON.stringify({ systemId: systemId ?? preparedSystemId, cardId }),
    );
  } else if (systemId) {
    try {
      if (cardId) {
        const current = await client.loyalty.cards.get(cardId);
        check(current.meta?.version, "Нет версии карты для cleanup");
        uncertainWrite = true;
        check(
          (await client.loyalty.cards.delete(cardId, {
            cascade: true,
            withPinnedItems: false,
            versionToCheck: current.meta.version,
          })) >= 1,
          "Удаление карты не подтверждено",
        );
        uncertainWrite = false;
      }

      // Contact выпуска — отдельный свой элемент; удаляем его явно после подтверждённого удаления карты.
      if (contactId) {
        const contact = await client.contacts.get(contactId);
        check(contact.id === contactId && contact.meta?.version, "Нет версии временного контакта");
        uncertainWrite = true;
        check(
          (await client.contacts.delete(contactId, {
            versionToCheck: contact.meta.version,
          })) >= 1,
          "Удаление контакта не подтверждено",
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
      console.log("Временная карта и программа удалены: OK");
    } catch (cause: unknown) {
      console.error("Cleanup остановлен без повторов:", JSON.stringify({ systemId, cardId }));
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
  console.log("loyalty-cards-patch-cas: серверный CAS, readback, bytes и cleanup — OK");
}
void main().catch((cause: unknown) => {
  console.error("loyalty-cards-patch-cas — FAILED");
  console.error(
    cause instanceof TorrowSdkError
      ? cause.toJSON()
      : cause instanceof CasAcceptanceError
        ? cause.message
        : "Не пройдена проверка сети/байтов; смотрите последний этап",
  );
  process.exitCode = 1;
});
