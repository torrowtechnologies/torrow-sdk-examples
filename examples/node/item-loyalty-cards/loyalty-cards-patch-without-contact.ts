/**
 * Карта без контактных данных: `patch` без них и с первым заполнением; стереть данные `update` нельзя.
 *
 * Карта, выпущенная без данных клиента, приходит с `contactInformation: null` и изменяется как любая: `patch` срока
 * оставляет её без данных, `patch` с `contactInformation` записывает данные впервые. У карты с данными сервер не даёт
 * их стереть: `update` без них — `InvalidInput` с `ApiErrorName.LoyaltyCardContactInformationRequired`.
 *
 * Сценарий: временная программа → карта без данных → patch срока → patch с данными → update без данных (отказ) →
 * очистка.
 * @exampleMutates true
 */
import {
  AnyoneAccess,
  ApiErrorName,
  InformationFieldType,
  LoyaltyCardIssueType,
  LoyaltyCardUpdateKeyInformation,
  LoyaltyCardUpdateNonKeyInformation,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  type LoyaltyCardItemForUpdate,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/loyalty-cards-patch-without-contact",
  });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен профиль текущего пользователя");
  }

  let systemId: string | undefined;
  let cardId: string | undefined;
  try {
    // 1. Временная программа, в которой карты можно изменять.
    const system = await client.loyalty.systems.create(
      {
        name: "SDK card without contact (temp)",
        loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
        loyaltyCardAnyoneAccess: AnyoneAccess.Read,
        loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyAllowed,
        loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyAllowed,
      },
      { profileId },
    );
    systemId = system.id ?? undefined;
    if (!systemId) {
      throw new Error("Создание программы не вернуло ID");
    }

    // 2. Карта на свой профиль без данных клиента: contactInformation не передаём.
    const issued = await client.loyalty.systems.createLoyaltyCard(systemId, { profileId });
    cardId = issued.id ?? undefined;
    if (!cardId) {
      throw new Error("Выпуск карты не вернул ID");
    }
    console.log("Карта выпущена, contactInformation:", JSON.stringify(issued.contactInformation ?? null));

    // 3. Изменить только срок: карта остаётся без контактных данных.
    const expiredDate = new Date("2031-01-01T00:00:00.000Z");
    const extended = await client.loyalty.cards.patch(cardId, { expiredDate });
    if (!extended.changed || extended.item.expiredDate?.getTime() !== expiredDate.getTime()) {
      throw new Error("patch срока не записал срок");
    }
    if (extended.item.contactInformation?.fields?.length) {
      throw new Error("patch срока не должен был добавить контактные данные");
    }
    console.log(
      "patch срока без данных: OK, contactInformation —",
      JSON.stringify(extended.item.contactInformation ?? null),
    );

    // 4. Первое заполнение контактных данных тем же patch.
    const filled = await client.loyalty.cards.patch(cardId, {
      contactInformation: {
        fields: [{ participationFieldType: InformationFieldType.FullName, value: "SDK: первый держатель" }],
      },
    });
    const holder = filled.item.contactInformation?.fields?.[0]?.value;
    if (!filled.changed || holder !== "SDK: первый держатель") {
      throw new Error("patch с первым заполнением не записал данные");
    }
    console.log("patch с первым заполнением: OK, держатель —", holder);

    // 5. Стереть данные нельзя: полная карта без contactInformation — отказ сервера, карта не меняется.
    const { contactInformation: _dropped, ...withoutContact } = await client.loyalty.cards.get(cardId);
    const body: LoyaltyCardItemForUpdate = withoutContact;
    try {
      await client.loyalty.cards.update(body);
      throw new Error("update без данных у карты с данными должен был отказать");
    } catch (error: unknown) {
      if (
        !(error instanceof TorrowSdkError) ||
        error.category !== TorrowSdkErrorCategory.InvalidInput ||
        error.http?.apiErrorName !== ApiErrorName.LoyaltyCardContactInformationRequired
      ) {
        throw error;
      }
      console.log("update без данных: отказ —", error.http.apiErrorName);
    }
    const after = await client.loyalty.cards.get(cardId);
    if (after.contactInformation?.fields?.[0]?.value !== "SDK: первый держатель") {
      throw new Error("После отказа update контактные данные должны остаться");
    }
    console.log("Контактные данные сохранены: OK");
  } finally {
    // 6. Очистка: карта, затем программа (по свежей версии каждого элемента).
    if (cardId) {
      const card = await client.loyalty.cards.get(cardId);
      await client.loyalty.cards.delete(cardId, { versionToCheck: card.meta?.version ?? undefined });
      console.log("Временная карта удалена");
    }
    if (systemId) {
      const system = await client.loyalty.systems.get(systemId);
      await client.loyalty.systems.delete(systemId, { versionToCheck: system.meta?.version ?? undefined });
      console.log("Временная программа удалена");
    }
  }
  console.log("loyalty-cards-patch-without-contact: OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
