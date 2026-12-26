import { ItemContentType, type NoteItem, type OperationType } from "@torrow/sdk-client";

/**
 * Определяет полноту полученного содержимого только по itemContentType.
 * Отсутствующий маркер не подтверждает Full и не означает NoRights.
 */
export function getNoteContentAccess(note: NoteItem): ItemContentType | undefined {
  switch (note.personalInfo?.itemContentType) {
    case ItemContentType.Full:
      return ItemContentType.Full;
    case ItemContentType.NoRights:
      return ItemContentType.NoRights;
    case ItemContentType.SubscriptionIsNotValid:
      return ItemContentType.SubscriptionIsNotValid;
    default:
      return undefined;
  }
}

/** Проверка доступности действия по последнему ответу; перед исполнением сервер проверит права заново. */
export function hasItemAccessOperation(note: NoteItem, operation: OperationType): boolean {
  return note.personalInfo?.operationList?.includes(operation) === true;
}
