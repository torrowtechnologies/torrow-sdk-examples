/**
 * Временная карта: multi-field CAS, замена существующих подписок, no-op и очистка.
 * Draft до серверного исправления cleanup общих картинок подписок; см. SDK verification report.
 * @exampleMutates true
 */
import {
  ItemPatchEffectStep,
  LoyaltyCardUpdateNonKeyInformation,
  LoyaltyCardUpdateKeyInformation,
  InformationFieldType,
  LoyaltyCardIssueType,
  AnyoneAccess,
  TorrowSdkError,
  TorrowSdkOperation,
  TorrowSdkErrorCategory,
  TorrowSdkEffectState,
  type LoyaltySystemItemForCreateOrUpdate,
  type LoyaltyCardItemPatch,
  type LoyaltyCardSubscriptionPatch,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const systemDraft: LoyaltySystemItemForCreateOrUpdate = {
  name: "SDK card patch (temp)",
  loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
  loyaltyCardAnyoneAccess: AnyoneAccess.Read,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyAllowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyAllowed,
  initialSubscription: { name: "Временный абонемент" },
};
const fields: LoyaltyCardItemPatch = {
  contactInformation: {
    fields: [{ participationFieldType: InformationFieldType.FullName, value: "SDK: изменённый держатель" }],
  },
  expiredDate: new Date("2030-01-01T00:00:00.000Z"),
};
const clearFields: LoyaltyCardItemPatch = { expiredDate: null };

async function main(): Promise<void> {
  // Профиль нужен только для выпуска своих временных данных; ручные ID не требуются.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/loyalty-cards-patch" });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен профиль текущего пользователя");
  }
  console.log("Сессия и профиль: OK");
  const preparedSystemId = client.loyalty.systems.generateId(profileId);
  let systemId: string | undefined;
  let cardId: string | undefined;
  let originalContactId: string | undefined;
  let uncertainWrite = false;
  let failed = false;
  let primaryFailure: unknown;
  console.log("Проверяемые временные данные:", JSON.stringify({ systemId: preparedSystemId }));
  try {
    uncertainWrite = true;
    const system = await client.loyalty.systems.create({ ...systemDraft, id: preparedSystemId }, { profileId });
    if (system.id !== preparedSystemId) {
      throw new Error("Создание программы не подтвердило подготовленный ID");
    }
    systemId = system.id;
    uncertainWrite = false;
    console.log("Программа создана:", systemId);

    uncertainWrite = true;
    const issued = await client.loyalty.systems.createLoyaltyCard(systemId, {
      profileId,
      contactInformation: {
        fields: [{ participationFieldType: InformationFieldType.FullName, value: "SDK: держатель" }],
      },
    });
    if (!issued.id) {
      throw new Error("Выпуск карты не вернул ID");
    }
    cardId = issued.id;
    uncertainWrite = false;
    console.log("Карта выпущена:", cardId);

    // Условие пользователя проверяется перед no-op и защищает исходный снимок.
    const before = await client.loyalty.cards.get(cardId);
    originalContactId = before.contactId ?? undefined;
    const originalVersion = before.meta?.version;
    if (!originalVersion) {
      throw new Error("Нет версии item для CAS");
    }
    uncertainWrite = true;
    const changed = await client.loyalty.cards.patch(cardId, fields, { versionToCheck: originalVersion });
    uncertainWrite = false;
    if (!changed.changed || changed.item.contactInformation?.fields?.[0]?.value !== "SDK: изменённый держатель") {
      throw new Error("ACK не подтвердил изменение контактных данных");
    }
    console.log("Несколько полей одним CAS PUT: OK");

    // Список заменяется целиком: сохраняем все исходные ID/атрибуты и меняем только название.
    // Metadata изображения не является write-входом, поэтому сохраняем только file ID.
    const subscriptions: LoyaltyCardSubscriptionPatch[] = (changed.item.subscriptions ?? []).map((subscription) => {
      if (!subscription.subscriptionId) {
        throw new Error("Нет ID существующей подписки");
      }

      return {
        ...subscription,
        subscriptionId: subscription.subscriptionId,
        name: "SDK: сохранённый абонемент",
        image: subscription.image?.id ? { id: subscription.image.id } : null,
      };
    });
    if (!subscriptions.length) {
      throw new Error("Начальная подписка не выпущена");
    }
    uncertainWrite = true;
    const replaced = await client.loyalty.cards.patch(cardId, { subscriptions });
    uncertainWrite = false;
    if (
      !replaced.changed ||
      replaced.item.subscriptions?.length !== subscriptions.length ||
      replaced.item.subscriptions[0]?.subscriptionId !== subscriptions[0]?.subscriptionId ||
      replaced.item.subscriptions[0]?.name !== "SDK: сохранённый абонемент"
    ) {
      throw new Error("ACK не подтвердил замену существующих подписок");
    }
    console.log("Замена существующих подписок без выпуска и финансовой операции: OK");

    // Fresh GET позволяет показать no-op на фактическом серверном enum состоянии.
    const current = await client.loyalty.cards.get(cardId);
    if (!current.state) {
      throw new Error("Нет состояния карты");
    }
    uncertainWrite = true;
    const noop = await client.loyalty.cards.patch(cardId, { state: current.state });
    uncertainWrite = false;
    if (noop.changed) {
      throw new Error("Ожидался no-op без PUT");
    }
    console.log("No-op: OK");

    // Устаревшая явная версия не подменяется свежим GET внутри SDK.
    try {
      uncertainWrite = true;
      await client.loyalty.cards.patch(cardId, clearFields, { versionToCheck: originalVersion });
      uncertainWrite = false;
      throw new Error("Ожидался конфликт исходной версии");
    } catch (cause) {
      if (
        !(cause instanceof TorrowSdkError) ||
        cause.category !== TorrowSdkErrorCategory.VersionConflict ||
        cause.effects?.[0]?.state !== TorrowSdkEffectState.NotApplied
      ) {
        throw cause;
      }
      uncertainWrite = false;
    }
    console.log("Конфликт устаревшей версии без записи: OK");

    // Null — явная очистка срока, а не пропуск. Подписки и остальные поля остаются.
    uncertainWrite = true;
    const cleared = await client.loyalty.cards.patch(cardId, clearFields);
    uncertainWrite = false;
    if (
      !cleared.changed ||
      cleared.item.expiredDate != null ||
      cleared.item.subscriptions?.length !== subscriptions.length
    ) {
      throw new Error("ACK не подтвердил очистку и сохранение подписок");
    }
    const verified = await client.loyalty.cards.get(cardId);
    if (
      verified.expiredDate != null ||
      verified.contactInformation?.fields?.[0]?.value !== "SDK: изменённый держатель" ||
      verified.subscriptions?.[0]?.subscriptionId !== subscriptions[0]?.subscriptionId
    ) {
      throw new Error("Контрольное чтение не подтвердило итоговое состояние");
    }
    console.log("Очистка и контрольное чтение: OK");
  } catch (cause: unknown) {
    // Patch сообщает доказанный NotApplied отдельно от потери ответа; после него cleanup своих данных безопасен.
    if (
      cause instanceof TorrowSdkError &&
      cause.operation === TorrowSdkOperation.LoyaltyCardsPatch &&
      cause.getEffectState(ItemPatchEffectStep.Write) === TorrowSdkEffectState.NotApplied
    ) {
      uncertainWrite = false;
    }
    failed = true;
    primaryFailure = cause;
  }

  // После известного исхода читаем свежие версии и удаляем только созданные сценарием элементы.
  if (uncertainWrite) {
    console.error(
      "Исход записи не подтверждён, cleanup/retry запрещён:",
      JSON.stringify({ systemId: systemId ?? preparedSystemId, cardId, originalContactId }),
    );
  } else if (systemId) {
    try {
      if (cardId) {
        const current = await client.loyalty.cards.get(cardId);
        originalContactId ??= current.contactId ?? undefined;
        if (!current.meta?.version) {
          throw new Error("Нет свежей версии для очистки карты");
        }
        uncertainWrite = true;
        const deleted = await client.loyalty.cards.delete(cardId, {
          versionToCheck: current.meta.version,
        });
        uncertainWrite = false;
        if (deleted !== 1) {
          throw new Error("Временная карта не удалена");
        }
      }

      // Выпуск также создал свой Contact: каскад карты не заменяет его явную очистку.
      if (originalContactId) {
        const contact = await client.contacts.get(originalContactId);
        if (contact.id !== originalContactId || !contact.meta?.version) {
          throw new Error("Нет версии временного контакта");
        }
        uncertainWrite = true;
        const deleted = await client.contacts.delete(originalContactId, {
          versionToCheck: contact.meta.version,
        });
        uncertainWrite = false;
        if (deleted !== 1) {
          throw new Error("Временный контакт не удалён");
        }
      }
      const finalSystem = await client.loyalty.systems.get(systemId);
      if (!finalSystem.meta?.version) {
        throw new Error("Нет версии для очистки программы");
      }
      uncertainWrite = true;
      const deleted = await client.loyalty.systems.delete(systemId, {
        versionToCheck: finalSystem.meta.version,
      });
      uncertainWrite = false;
      if (deleted !== 1) {
        throw new Error("Временная программа не удалена");
      }
    } catch (cause: unknown) {
      console.error("Cleanup остановлен без повторов:", JSON.stringify({ systemId, cardId, originalContactId }));
      if (!failed) {
        failed = true;
        primaryFailure = cause;
      }
    }
  }
  if (failed) {
    throw primaryFailure;
  }
  if (uncertainWrite) {
    throw new Error("Cleanup не подтверждён");
  }
  console.log("loyalty-cards-patch: все шаги выполнены, временные элементы удалены — OK");
}
void main().catch((cause: unknown) => {
  console.error("loyalty-cards-patch: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());
    console.error(cause.publicMessage ?? "Не удалось изменить карту лояльности.");
    if (cause.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error("Исход записи неизвестен: прочитайте состояние перед повтором или удалением.");
    }
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка");
  }
  process.exitCode = 1;
});
