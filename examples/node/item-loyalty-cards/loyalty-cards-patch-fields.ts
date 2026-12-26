/**
 * Восемь root-полей карты одним PUT: readback, сохранность серверного номера, clear и восстановление связи контакта.
 * Нет фиктивных referral IDs: проверяется пустой список, выпуск программ referrals вне SDK scope.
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
  LoyaltyCardState,
  TorrowSdkError,
  TorrowSdkOperation,
  type LoyaltyCardItemPatch,
  type LoyaltySystemItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const SYSTEM_DRAFT: LoyaltySystemItemForCreateOrUpdate = {
  name: "SDK live card fields (temp)",
  loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
  loyaltyCardAnyoneAccess: AnyoneAccess.Read,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyAllowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyAllowed,
  initialSubscription: { name: "SDK fields subscription" },
};
const FIELDS: Omit<LoyaltyCardItemPatch, "subscriptions"> = {
  contactId: null,
  state: LoyaltyCardState.Issued,
  issueDate: new Date("2026-01-01T00:00:00.000Z"),
  expiredDate: new Date("2030-01-01T00:00:00.000Z"),
  contactInformation: {
    fields: [{ participationFieldType: InformationFieldType.FullName, value: "SDK fields holder" }],
  },
  cardIssueInformation: { trackingInformation: { utm: { source: "sdk-live", medium: "acceptance" } } },
  allowedReferralProgramIds: [],
};
const CLEAR_STEPS: readonly LoyaltyCardItemPatch[] = [
  { cardIssueInformation: null },
  { issueDate: null },
  { expiredDate: null },
  { allowedReferralProgramIds: [] },
  { subscriptions: [] },
];

/** Локальное безопасное сообщение без DTO/URL. */
class FieldAcceptanceError extends Error {}
function check(value: unknown, message: string): asserts value {
  if (!value) {
    throw new FieldAcceptanceError(message);
  }
}
async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/loyalty-cards-patch-fields" });
  const profileId = (await client.user.profiles.list())[0]?.id;
  check(profileId, "Нужен профиль текущего пользователя");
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
    const created = await client.loyalty.systems.create({ ...SYSTEM_DRAFT, id: preparedSystemId }, { profileId });
    check(created.id === preparedSystemId, "Не подтверждён ID программы");
    systemId = created.id;
    const issued = await client.loyalty.systems.createLoyaltyCard(systemId, {
      profileId,
      contactInformation: {
        fields: [{ participationFieldType: InformationFieldType.FullName, value: "SDK original fields holder" }],
      },
    });
    check(issued.id, "Не подтверждён ID карты");
    cardId = issued.id;
    uncertainWrite = false;
    const before = await client.loyalty.cards.get(cardId);
    check(before.meta?.version && before.contactId, "Нет исходной версии или автоматически созданного контакта");
    originalContactId = before.contactId;
    const originalNumber = JSON.stringify(before.cardNumber);
    const subscriptionId = before.subscriptions?.[0]?.subscriptionId;
    check(subscriptionId, "Нет исходной подписки");
    console.log("Временная карта создана:", JSON.stringify({ cardId, originalContactId }));

    // Полный список сохраняет серверные поля подписки, меняя только её название.
    const fields: LoyaltyCardItemPatch = {
      ...FIELDS,
      subscriptions: (before.subscriptions ?? []).map((subscription) => {
        check(subscription.subscriptionId, "Нет subscriptionId");

        return {
          ...subscription,
          subscriptionId: subscription.subscriptionId,
          name: "SDK fields renamed",
          image: subscription.image?.id ? { id: subscription.image.id } : null,
        };
      }),
    };
    uncertainWrite = true;
    const result = await client.loyalty.cards.patch(cardId, fields, { versionToCheck: before.meta.version });
    uncertainWrite = false;
    check(result.changed, "Ожидалась запись восьми полей");
    const read = await client.loyalty.cards.get(cardId);
    check(read.contactId == null && read.state === LoyaltyCardState.Issued, "Не сохранены contactId/state");
    check(
      read.issueDate?.getTime() === FIELDS.issueDate?.getTime() &&
        read.expiredDate?.getTime() === FIELDS.expiredDate?.getTime(),
      "Не сохранены даты",
    );
    check(JSON.stringify(read.cardNumber) === originalNumber, "Изменился назначенный сервером номер");
    check(read.contactInformation?.fields?.[0]?.value === "SDK fields holder", "Не сохранены контактные данные");
    check(
      read.cardIssueInformation?.trackingInformation?.utm?.source === "sdk-live" &&
        read.cardIssueInformation.trackingInformation.utm.medium === "acceptance",
      "Не сохранены сведения выпуска",
    );
    check(!read.allowedReferralProgramIds?.length, "Не сохранён пустой список referrals");
    check(
      read.subscriptions?.length === 1 &&
        read.subscriptions[0]?.subscriptionId === subscriptionId &&
        read.subscriptions[0]?.name === "SDK fields renamed",
      "Не сохранена существующая подписка",
    );
    console.log("Восемь root-полей и сохранность номера: независимый readback — OK");

    // Каждый clear проверяется отдельным PUT/GET: первый красный шаг указывает конкретное поле.
    for (const clear of CLEAR_STEPS) {
      const field = Object.keys(clear)[0];
      uncertainWrite = true;
      console.log("Начало clear:", field);
      await client.loyalty.cards.patch(cardId, clear);
      uncertainWrite = false;
      const cleared = await client.loyalty.cards.get(cardId);
      for (const [key, expected] of Object.entries(clear)) {
        const actual: unknown = Reflect.get(cleared, key);
        check(
          Array.isArray(expected) ? actual == null || (Array.isArray(actual) && actual.length === 0) : actual == null,
          `Clear ${key} не подтверждён`,
        );
      }
      check(cleared.contactInformation?.fields?.[0]?.value === "SDK fields holder", "Clear изменил соседние данные");
      check(JSON.stringify(cleared.cardNumber) === originalNumber, "Clear изменил назначенный сервером номер");
      console.log("Clear/readback: OK", JSON.stringify({ field, version: cleared.meta?.version }));
    }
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
  }

  if (uncertainWrite) {
    console.error(
      "Исход записи не подтверждён, cleanup/retry запрещён:",
      JSON.stringify({ systemId: systemId ?? preparedSystemId, cardId, originalContactId }),
    );
  } else if (systemId) {
    try {
      if (cardId) {
        // Вернуть связь с нашим исходным контактом, чтобы cleanup не оставлял его отсоединённым.
        let current = await client.loyalty.cards.get(cardId);
        if (originalContactId && current.contactId !== originalContactId) {
          uncertainWrite = true;
          await client.loyalty.cards.patch(cardId, { contactId: originalContactId });
          uncertainWrite = false;
          current = await client.loyalty.cards.get(cardId);
          check(current.contactId === originalContactId, "Восстановление contactId не подтверждено");
        }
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

      // Временный Contact был создан выпуском карты; его удаление — отдельный подтверждённый шаг.
      if (originalContactId) {
        const contact = await client.contacts.get(originalContactId);
        check(contact.id === originalContactId && contact.meta?.version, "Нет версии временного контакта");
        uncertainWrite = true;
        check(
          (await client.contacts.delete(originalContactId, {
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
      console.log("Временные карта и программа удалены: OK");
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
  check(!uncertainWrite, "Cleanup не подтверждён");
  console.log("loyalty-cards-patch-fields: восемь полей, сохранность номера, clear, readback и cleanup — OK");
}
void main().catch((cause: unknown) => {
  console.error("loyalty-cards-patch-fields — FAILED");
  console.error(
    cause instanceof TorrowSdkError
      ? cause.toJSON()
      : cause instanceof FieldAcceptanceError
        ? cause.message
        : "Не пройден этап live проверки",
  );
  process.exitCode = 1;
});
