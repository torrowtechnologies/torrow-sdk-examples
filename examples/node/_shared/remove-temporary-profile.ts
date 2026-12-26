import type { ContactItem, TorrowClient } from "@torrow/sdk-client";

/** Снимает только временную профильную связь, когда другой выбранный SDK default подтверждён. */
export async function removeTemporaryProfile(client: TorrowClient, temporaryId: string): Promise<ContactItem[]> {
  // Перед удалением собираем полный текущий список и выбранный default через публичный SDK.
  const profiles = await client.user.profiles.list();
  const ids = profiles.map((profile) => profile?.id);
  const selected = await client.user.profiles.getDefault();

  // Отказываемся от записи, если временный Профиль, второй Профиль или иной выбранный default не доказаны.
  if (
    ids.length < 2 ||
    ids.some((id) => typeof id !== "string" || id.trim().length === 0) ||
    new Set(ids).size !== ids.length ||
    !ids.includes(temporaryId) ||
    typeof selected?.id !== "string" ||
    !ids.includes(selected.id) ||
    selected.id === temporaryId
  ) {
    throw new Error("Другой выбранный default и оставшийся Профиль не подтверждены; проверьте состояние вручную");
  }

  // Удаляем только проверенную временную связь; фасад повторно проверит условия перед DELETE.
  return client.user.profiles.delete(temporaryId);
}
