/**
 * Личные представления карт лояльности под программой — `client.links.list(TorrowObjectType.LoyaltyCard, …)`.
 * Пример создаёт временную программу и карту, сохраняет карту в личный список, кладёт её User-связью под
 * программу (`saveToMindMap` с `parentItemId`), находит в списке и затем удаляет все временные данные.
 */
import {
  PlacementKind,
  TorrowObjectType,
  LoyaltyCardUpdateNonKeyInformation,
  LoyaltyCardUpdateKeyInformation,
  AnyoneAccess,
  LoyaltyCardIssueType,
  type CreateLoyaltyCardReq,
  type LoyaltyCardView,
  type LoyaltySystemItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { sampleViewChildIdPrefixes, summarizeExampleResult } from "../_shared/log-example-result.js";

// Карты нельзя создать напрямую: сначала нужна программа лояльности с правилами выпуска.
const systemDraft: LoyaltySystemItemForCreateOrUpdate = {
  loyaltyCardIssueType: LoyaltyCardIssueType.Manual,
  loyaltyCardAnyoneAccess: AnyoneAccess.None,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyDisallowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyDisallowed,
  name: "SDK loyalty-card links (temp)",
  description: "Temporary loyalty system for the loyalty-card links example.",
};

function viewChildId(view: LoyaltyCardView): string | undefined {
  return view.masterItemId ?? view.itemObject?.id ?? view.itemLink?.itemId ?? undefined;
}

function summarizeCleanupError(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) {
    return { type: typeof error };
  }

  const httpError = error as Error & {
    status?: unknown;
    apiErrorName?: unknown;
    requestId?: unknown;
    traceIdentifier?: unknown;
  };

  return {
    name: error.name,
    message: error.message,
    status: httpError.status,
    apiErrorName: httpError.apiErrorName,
    requestId: httpError.requestId,
    traceIdentifier: httpError.traceIdentifier,
  };
}

async function main(): Promise<void> {
  // Восстанавливаем пользовательскую сессию: она нужна для профиля и всех мутаций ниже.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/loyalty-cards-links-list-user",
  });

  // profileId берётся из API текущей учётной записи, а не из переменной окружения.
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let systemId: string | undefined;
  let cardId: string | undefined;
  let scenarioFailed = false;
  let scenarioError: unknown;
  try {
    // Временная программа выступает фабрикой карты и parent для проверяемой User-связи.
    const system = await client.loyalty.systems.create(systemDraft, { profileId });
    systemId = system.id ?? undefined;
    if (!systemId) {
      throw new Error("loyalty.systems.create: в ответе нет id программы");
    }
    console.log("create system:", JSON.stringify(summarizeExampleResult(system)));

    const cardDraft: CreateLoyaltyCardReq = {
      profileId,
      basisItemId: null,
    };
    const card = await client.loyalty.systems.createLoyaltyCard(systemId, cardDraft);
    cardId = card.id ?? undefined;
    if (!cardId) {
      throw new Error("createLoyaltyCard: в ответе нет id карты");
    }
    console.log("create card:", JSON.stringify(summarizeExampleResult(card)));

    // У выпущенной карты ещё нет подписчиков: сначала сохраняем её в личный список,
    // чтобы получить Read на child перед прикреплением к программе.
    const participation = await client.loyalty.cards.saveToMindMap(cardId, {
      userProfileId: profileId,
      offlinable: true,
    });
    console.log("save card to personal list:", JSON.stringify(summarizeExampleResult(participation)));

    // Тот же saveToMindMap с parentItemId кладёт карту User-связью под программу (как сохранение по ссылке).
    const placement = await client.loyalty.cards.saveToMindMap(cardId, {
      parentItemId: systemId,
      userProfileId: profileId,
      offlinable: true,
    });
    console.log("attach card under system:", JSON.stringify(summarizeExampleResult(placement)));

    // Для list тип задаётся явно: child имеет тип LoyaltyCard, а parent — LoyaltySystem.
    const views = await client.links.list(TorrowObjectType.LoyaltyCard, {
      kind: PlacementKind.User,
      parentId: systemId,
      take: 20,
      skip: 0,
    });
    if (!views.some((view) => viewChildId(view) === cardId)) {
      throw new Error(`loyalty card ${cardId} не найдена в личном списке программы ${systemId}`);
    }
    console.log(
      JSON.stringify({
        domain: "loyaltycards",
        parentId: systemId,
        count: views.length,
        sampleChildIdPrefixes: sampleViewChildIdPrefixes(views),
      }),
    );
  } catch (error: unknown) {
    scenarioFailed = true;
    scenarioError = error;
  }

  const cleanupErrors: unknown[] = [];

  // Карту удаляем раньше программы; cascade программы сам по себе карту не удаляет.
  if (cardId) {
    try {
      const deletedCount = await client.loyalty.cards.delete(cardId, {
        cascade: true,
        withPinnedItems: false,
      });
      console.log(`cleanup delete card ${cardId}: removed ${deletedCount} item(s)`);
    } catch (error: unknown) {
      cleanupErrors.push(error);
      console.warn(`cleanup delete card ${cardId} failed:`, JSON.stringify(summarizeCleanupError(error)));
    }
  }
  if (systemId) {
    try {
      // Программу удаляем последней, когда зависимая тестовая карта уже очищена.
      const deletedCount = await client.loyalty.systems.delete(systemId, {
        cascade: true,
        withPinnedItems: false,
      });
      console.log(`cleanup delete system: removed ${deletedCount} item(s)`);
    } catch (error: unknown) {
      cleanupErrors.push(error);
      console.warn(`cleanup delete system ${systemId} failed:`, JSON.stringify(summarizeCleanupError(error)));
    }
  }

  if (scenarioFailed) {
    throw scenarioError;
  }
  if (cleanupErrors.length > 0) {
    throw new AggregateError(
      cleanupErrors,
      "Не удалось полностью очистить данные примера loyalty-cards-links-list-user",
    );
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
