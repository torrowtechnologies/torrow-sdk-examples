/**
 * Временная программа лояльности: CAS и настройки будущих карт, затем очистка.
 * Создаёт и удаляет свой элемент; сессия — через общий auth helper (env только для auth).
 * Сообщения показывают пройденные шаги и итог; при отказе автоматических retry/cleanup нет.
 */
import {
  LoyaltyCardUpdateNonKeyInformation,
  LoyaltyCardUpdateKeyInformation,
  LoyaltyCardIssueType,
  AnyoneAccess,
  type LoyaltySystemItemForCreateOrUpdate,
  TorrowSdkError,
  TorrowSdkEffectState,
  type LoyaltySystemItemPatch,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const fields: LoyaltySystemItemPatch = {
  name: "SDK patch: программа лояльности",
  description: "Настройки будущего выпуска",
  loyaltyCardUsagePeriod: 365,
  initialSubscription: { name: "Стартовый абонемент", usagePeriod: 30 },
};
const createDraft: LoyaltySystemItemForCreateOrUpdate = {
  name: "SDK patch (temp)",
  description: "Исходное описание",

  // Обязательные настройки выпуска, как в форме создания программы.
  loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
  loyaltyCardAnyoneAccess: AnyoneAccess.Read,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyDisallowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyDisallowed,
};

const clearFields: LoyaltySystemItemPatch = { description: null };

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/loyalty-systems-patch" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error("Нужен профиль пользователя для временной программы");
  }
  console.log("Выбрать профиль: OK");

  // Создать временную программу лояльности.
  const created = await client.loyalty.systems.create(createDraft, { profileId });
  if (!created.id) {
    throw new Error("create не вернул ID программы");
  }
  console.log("Создать временную программу лояльности:", JSON.stringify({ itemId: created.id }));

  // Прочитать программу и проверить версию.
  const before = await client.loyalty.systems.get(created.id);
  if (!before.meta?.version) {
    throw new Error("Нет версии всего item для CAS");
  }
  console.log("Прочитать программу и проверить версию:", JSON.stringify({ version: before.meta.version }));

  // Настройки начального абонемента заменяются целиком; существующие карты не затрагиваются.
  // Изменить настройки будущих карт.
  const updated = await client.loyalty.systems.patch(created.id, fields, { versionToCheck: before.meta.version });
  console.log(
    "Изменить настройки будущих карт:",
    JSON.stringify({ changed: updated.changed, version: updated.item.meta?.version }),
  );

  // Только description очищается, остальные настройки сохраняются.
  // Очистить описание.
  const cleared = await client.loyalty.systems.patch(created.id, clearFields);

  console.log("Очистить описание:", JSON.stringify({ changed: cleared.changed }));

  // Удалить временную программу.
  const version = cleared.item.meta?.version;
  if (!version) {
    throw new Error("Нет подтверждённой ACK версии для удаления временного item");
  }
  const deletedCount = await client.loyalty.systems.delete(created.id, {
    versionToCheck: version,
  });
  if (deletedCount !== 1) {
    throw new Error("Ожидалось удаление одного временного элемента, удалено: " + deletedCount);
  }
  console.log("Удалить временную программу:", JSON.stringify({ deletedCount }));
  console.log("loyalty-systems-patch: все шаги выполнены, временный элемент удалён — OK");
}
void main().catch((cause: unknown) => {
  console.error("loyalty-systems-patch: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());

    // Пояснение предназначено для человека; optional-поле не заменяет category/effects для решений.
    console.error(cause.publicMessage ?? "Не удалось выполнить операцию с программой лояльности.");
    if (cause.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error("Исход записи неизвестен: отдельно прочитайте состояние перед повтором или удалением.");
    }
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }

  // После ошибки не запускаем retry/cleanup: ACK мог быть потерян, а версия могла измениться.
  process.exitCode = 1;
});
