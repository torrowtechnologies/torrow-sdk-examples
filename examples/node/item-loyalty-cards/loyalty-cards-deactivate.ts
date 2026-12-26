/**
 * Деактивация карты клиента — смена `state` через `loyalty.cards.update`.
 * `LoyaltyCardState`: Issued → Actived → **Blocked** (деактивация) → Closed.
 *
 * Самодостаточно: temp system → createLoyaltyCard → update(state: Blocked) → cleanup.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import {
  LoyaltyCardUpdateNonKeyInformation,
  LoyaltyCardUpdateKeyInformation,
  LoyaltyCardIssueType,
  AnyoneAccess,
  LoyaltyCardState,
  type CreateLoyaltyCardReq,
  type LoyaltyCardItemForUpdate,
  type LoyaltySystemItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const draft: LoyaltySystemItemForCreateOrUpdate = {
  loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
  loyaltyCardAnyoneAccess: AnyoneAccess.Read,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyDisallowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyDisallowed,
  name: "SDK loyalty-cards-deactivate (temp)",
  description: "Temporary loyalty system for card state → Blocked.",
};

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/loyalty-cards-deactivate",
  });

  // 1. Профиль.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let systemId: string | undefined;
  let cardId: string | undefined;
  let cardVersionToCheck: number | undefined;
  try {
    // 2. Временная программа + выпуск карты (AutoActive → обычно Actived).
    const created = await client.loyalty.systems.create(draft, { profileId });
    if (!created.id) {
      throw new Error("create: в ответе нет id программы");
    }
    systemId = created.id;
    console.log("create system:", JSON.stringify(summarizeExampleResult(created)));

    const cardDraft: CreateLoyaltyCardReq = {
      profileId,
      basisItemId: null,
    };
    const card = await client.loyalty.systems.createLoyaltyCard(systemId, cardDraft);
    if (!card.id) {
      throw new Error("createLoyaltyCard: в ответе нет id карты");
    }
    cardId = card.id;
    console.log(
      "createLoyaltyCard:",
      JSON.stringify({
        ...summarizeExampleResult(card),
        state: card.state ?? null,
        fullNumber: card.cardNumber?.fullNumber ?? null,
      }),
    );

    // 3. Деактивация: state → Blocked. PUT — полная карта, как её вернул GET; карта выпущена без данных клиента,
    //    contactInformation остаётся пустым — сервер это принимает.
    const before = await client.loyalty.cards.get(cardId);
    const toUpdate: LoyaltyCardItemForUpdate = {
      ...before,
      state: LoyaltyCardState.Blocked,
    };
    const updated = await client.loyalty.cards.update(toUpdate, {
      versionToCheck: before.meta?.version ?? undefined,
      isNeedAnnouncement: false,
    });
    console.log(
      "update (deactivate → Blocked):",
      JSON.stringify({
        ...summarizeExampleResult(updated),
        state: updated.state ?? null,
      }),
    );

    // 4. Проверить состояние после update.
    const after = await client.loyalty.cards.get(cardId);
    cardVersionToCheck = after.meta?.version ?? undefined;
    console.log(
      "get (after deactivate):",
      JSON.stringify({
        ...summarizeExampleResult(after),
        state: after.state ?? null,
      }),
    );
    if (after.state !== LoyaltyCardState.Blocked) {
      throw new Error(`ожидали state=Blocked, получили ${JSON.stringify(after.state)}`);
    }
    console.log("loyalty-cards-deactivate: OK");
  } finally {
    // 5. Cleanup: карта, затем программа.
    if (cardId) {
      const n = await client.loyalty.cards.delete(cardId, {
        cascade: true,
        withPinnedItems: false,
        versionToCheck: cardVersionToCheck,
        isNeedAnnouncement: false,
      });
      console.log(`cleanup delete card: removed ${n} item(s)`);
    }
    if (systemId) {
      const n = await client.loyalty.systems.delete(systemId, {
        cascade: true,
        withPinnedItems: false,
        versionToCheck: undefined,
        isNeedAnnouncement: false,
      });
      console.log(`cleanup delete system: removed ${n} item(s)`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
