/**
 * Владелец создаёт закрытую заметку; второй аккаунт проверяет отказ чтения.
 * Сервер может вернуть карточку NoRights либо отказ с категорией AccessDenied.
 * Нужна peer-сессия: TORROW_PEER_AUTH_ACCOUNT_NAME + TYPE либо TORROW_PEER_TOKEN_FILE.
 * @exampleMutates true
 */
import {
  ParticipantState,
  OperationType,
  ItemContentType,
  NoteType,
  ApiErrorName,
  PublicityType,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  type NoteItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { getNoteContentAccess, hasItemAccessOperation } from "../_shared/item-content-access.js";
import {
  assertExampleSessionHasAccess,
  openExampleAuthSession,
  openPeerExampleAuthSession,
} from "../_shared/session-otp-chain.js";

const draft: NoteItemForCreateOrUpdate = {
  name: "SDK example access denied",
  noteType: NoteType.Text,
  data: "Only the owner may read this temporary note.",
};

async function main(): Promise<void> {
  // Две независимые авторизованные сессии нужны, чтобы отказ не зависел от ручного ID или чужих данных.
  const owner = await openExampleAuthSession({ userAgent: "torrow-sdk-example/item-access-denied-owner" });
  assertExampleSessionHasAccess(owner.session);
  const peer = await openPeerExampleAuthSession({ userAgent: "torrow-sdk-example/item-access-denied-peer" });
  if (!peer) {
    throw new Error("Для проверки отказа настройте peer auth или TORROW_PEER_TOKEN_FILE.");
  }
  assertExampleSessionHasAccess(peer.session);

  // Идентичность обоих участников получаем через SDK до создания временной заметки.
  const ownerProfileId = (await owner.client.user.profiles.list())[0]?.id;
  const peerProfileId = (await peer.client.user.profiles.list())[0]?.id;
  if (!ownerProfileId || !peerProfileId || ownerProfileId === peerProfileId) {
    throw new Error("Нужны два разных профиля владельца и peer, полученных через profiles.list.");
  }

  let noteId: string | undefined;
  let primaryError: unknown;
  try {
    // Personal задан явно: peer не получает гостевой токен, приглашение или доступ через ссылку.
    const created = await owner.client.notes.create(draft, {
      profileId: ownerProfileId,
      publicityType: PublicityType.Personal,
    });
    noteId = created.id ?? undefined;
    if (!noteId) {
      throw new Error("notes.create не подтвердил id; проверьте возможный результат записи вручную, без retry/delete.");
    }

    // Независимое чтение владельцем подтверждает, что заметка существует и содержит ожидаемый текст.
    const ownerRead = await owner.client.notes.get(noteId);
    if (getNoteContentAccess(ownerRead) !== ItemContentType.Full || ownerRead.data !== draft.data) {
      throw new Error("Владелец не получил полное ожидаемое содержимое временной заметки.");
    }

    // Peer читает тот же ID; один из двух серверных способов отказа должен скрыть содержимое.
    try {
      const peerRead = await peer.client.notes.get(noteId);
      if (getNoteContentAccess(peerRead) !== ItemContentType.NoRights || peerRead.data) {
        throw new Error("Peer получил содержимое или ответ без подтверждённого NoRights.");
      }
      console.log("Карточка получена, но доступа к содержимому нет.");
      if (peerRead.personalInfo?.participantState === ParticipantState.Requested) {
        console.log("Запрос доступа уже ожидает решения владельца.");
      } else if (hasItemAccessOperation(peerRead, OperationType.RequestAccessToItem)) {
        console.log("Доступ можно отдельно запросить; этот сценарий не меняет состояние участия.");
      }
    } catch (error: unknown) {
      if (!(error instanceof TorrowSdkError)) {
        throw error;
      }

      // Отказ в доступе распознаётся по категории при любом HTTP-статусе; имя ошибки только уточняет причину.
      if (error.category !== TorrowSdkErrorCategory.AccessDenied) {
        throw error;
      }
      console.log(
        error.http?.apiErrorName === ApiErrorName.NoRightsToElements
          ? "Нет прав на чтение заметки."
          : "Сервер запретил запрос; предметная причина не указана.",
      );

      // Для диагностики выводим только безопасные поля; тело ответа, URL и токены не выводим.
      console.log({
        status: error.http?.status,
        apiErrorName: error.http?.apiErrorName,
        code: error.http?.apiCode,
        requestId: error.http?.requestId,
        traceIdentifier: error.http?.traceIdentifier,
      });
    }
    console.log("Отказ чтения временной заметки подтверждён.");
  } catch (error: unknown) {
    primaryError = error;
  } finally {
    // Очищаем только подтверждённо созданный элемент; ошибка cleanup не скрывает первичный отказ.
    if (noteId) {
      try {
        const deletedCount = await owner.client.notes.delete(noteId);
        if (deletedCount < 1) {
          console.error(`Удаление заметки ${noteId} не подтверждено; проверьте её состояние вручную.`);
          if (primaryError === undefined) {
            primaryError = new Error("Удаление временной заметки не подтверждено.");
          }
        } else {
          console.log(`cleanup delete note: removed ${deletedCount} item(s)`);
        }
      } catch (cleanupError: unknown) {
        console.error(`Очистка заметки ${noteId} не подтверждена; проверьте её состояние вручную.`);
        if (primaryError === undefined) {
          primaryError = cleanupError;
        }
      }
    }
  }
  if (primaryError !== undefined) {
    throw primaryError;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Пример не завершён.");
  process.exitCode = 1;
});
