/**
 * Операции программы лояльности по заказу по снимкам ресурсов (bookingLoyaltyTransactions) — баллы за запись.
 * Сколько заказ начислит по каждой программе и продукту, как детали заказа в приложении. Пример создаёт программу
 * лояльности, Услугу аренды (произвольная длительность) и два ресурса с операциями этой программы — переговорную
 * (Аренда, 1 ч, +10 баллов за час) и кофе (Продажа, +5 баллов за штуку), читает их через SDK и считает операции для
 * записи на 2 часа с переговорной × 1 и кофе × 2: 2 ч / 1 ч × 10 + 5 × 2 = 30 баллов. Затем удаляет созданное.
 * Запуск: npx tsx --env-file=.env examples/node/item-loyalty-systems/loyalty-systems-booking-transactions.ts
 * @exampleMutates true
 */
import { strict as assert } from "node:assert";
import {
  AnyoneAccess,
  bookingLoyaltyTransactions,
  LoyaltyCardIssueType,
  LoyaltyCardUpdateKeyInformation,
  LoyaltyCardUpdateNonKeyInformation,
  ServiceType,
  UsageType,
  type LoyaltySystemItemForCreateOrUpdate,
  type LoyaltyTransactionProperties,
  type ResourceItemForCreateOrUpdate,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { ResourceBuilder, ServiceBuilder } from "@torrow/sdk-client/builders";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

/** Единица тарификации переговорной — 1 час. */
const HOUR_SECONDS = 3600;
/** Номер продукта программы, в котором считаются баллы. */
const POINTS_PRODUCT = 1;

/** Программа лояльности с одним продуктом «Баллы»; остальное — дефолты формы создания приложения Torrow. */
const loyaltySystemDraft: LoyaltySystemItemForCreateOrUpdate = {
  name: "SDK баллы за заказ",
  loyaltyCardIssueType: LoyaltyCardIssueType.AutoActive,
  loyaltyCardAnyoneAccess: AnyoneAccess.Read,
  loyaltyCardUpdateKeyInformation: LoyaltyCardUpdateKeyInformation.NonKeyDisallowed,
  loyaltyCardUpdateNonKeyInformation: LoyaltyCardUpdateNonKeyInformation.KeyDisallowed,
  accountingProductNames: [
    {
      productId: POINTS_PRODUCT,
      name: { languageMessageList: [{ default: true, languageList: ["ru"], text: "Баллы" }] },
    },
  ],
};

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-ts/examples/loyalty-systems-booking-transactions",
  });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один профиль пользователя.");
  }

  let loyaltySystemId: string | undefined;
  let serviceId: string | undefined;
  const resourceIds: string[] = [];
  try {
    // 1. Программа лояльности: её id — ключ операций ресурсов (`loyaltyTransactionPropertiesList[].loyaltySystemId`).
    const runId = String(Date.now());
    const loyaltySystem = await client.loyalty.systems.create(
      { ...loyaltySystemDraft, name: `${loyaltySystemDraft.name} (${runId})` },
      { profileId },
    );
    loyaltySystemId = loyaltySystem.id ?? undefined;
    if (!loyaltySystemId) {
      throw new Error("Созданная программа лояльности не содержит id.");
    }

    // 2. Услуга аренды: тип Rent даёт произвольную длительность (`SessionDurationType.Custom`) — длину записи
    // выбирает клиент, а почасовые ресурсы начисляют пропорционально ей.
    const workBegin = new Date();
    workBegin.setUTCDate(workBegin.getUTCDate() + 1);
    workBegin.setUTCHours(9, 0, 0, 0);
    const workEnd = new Date(workBegin);
    workEnd.setUTCHours(18, 0, 0, 0);
    const serviceDraft: ServiceItemForCreateOrUpdate = {
      name: `SDK баллы за аренду (${runId})`,
      schedule: { scheduleRanges: [{ name: "Рабочий день", beginning: workBegin, ending: workEnd }] },
      participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
    };
    const built = ServiceBuilder.create(serviceDraft)
      .withType(ServiceType.Rent)
      .addResourceStep({ key: "room", groupName: "Переговорная", usageType: UsageType.Rent })
      .addResourceStep({ key: "coffee", groupName: "Кофе", usageType: UsageType.Sale })
      .addTimeStep()
      .build();
    const service = await client.services.create(built.body, { profileId });
    serviceId = service.id ?? undefined;
    if (!serviceId) {
      throw new Error("Созданная услуга не содержит id.");
    }

    // 3. Ресурсы с операциями программы: значение операции — за единицу ресурса. У переговорной единица — час
    // (`duration`), у кофе — штука.
    const operations = (points: number): LoyaltyTransactionProperties[] => [
      { loyaltySystemId, isNewSubscription: false, transactionValues: [{ product: POINTS_PRODUCT, amount: points }] },
    ];
    const roomDraft: ResourceItemForCreateOrUpdate = {
      name: `Переговорная (${runId})`,
      usageType: UsageType.Rent,
      duration: HOUR_SECONDS,
      loyaltyTransactionPropertiesList: operations(10),
    };
    const coffeeDraft: ResourceItemForCreateOrUpdate = {
      name: `Кофе (${runId})`,
      usageType: UsageType.Sale,
      amountProperties: { measure: 0, totalAmount: 20, firstValue: 1, plusStep: 1, minusStep: 1, digitsInMeasure: 0 },
      loyaltyTransactionPropertiesList: operations(5),
    };
    const drafts = [
      { draft: roomDraft, groupId: built.resourceGroupIds.room },
      { draft: coffeeDraft, groupId: built.resourceGroupIds.coffee },
    ];
    for (const { draft, groupId } of drafts) {
      const body = ResourceBuilder.create(draft).attachToService(service, groupId).build().body;
      const resource = await client.resources.create(body, { profileId, parentId: serviceId });
      if (!resource.id) {
        throw new Error(`Созданный ресурс ${draft.name} не содержит id.`);
      }
      resourceIds.push(resource.id);
    }

    // 4. Снимки для расчёта читаем через SDK, как хост читает ресурсы заказа: функция берёт из них операции, вид и
    // длительность. Услуга нужна ради вида длительности и точности.
    const [roomId, coffeeId] = resourceIds as [string, string];
    const room = await client.resources.get(roomId);
    const coffee = await client.resources.get(coffeeId);
    const readService = await client.services.get(serviceId);
    assert.equal(room.loyaltyTransactionPropertiesList?.[0]?.loyaltySystemId, loyaltySystemId, "операции переговорной");
    assert.equal(coffee.loyaltyTransactionPropertiesList?.[0]?.loyaltySystemId, loyaltySystemId, "операции кофе");

    // 5. Запись на 2 часа завтра 10:00–12:00 UTC: переговорная × 1, кофе × 2. bookingLoyaltyTransactions — чистая
    // функция без запросов: почасовой ресурс — 2 ч / 1 ч × 10 × 1 = 20, кофе — 5 × 2 = 10; значения одного продукта
    // программы складываются.
    const from = new Date(workBegin);
    from.setUTCHours(10);
    const timePeriod = { from, to: new Date(from.getTime() + 2 * HOUR_SECONDS * 1000) };
    const orderResources = [
      { resource: room, amount: 1 },
      { resource: coffee, amount: 2 },
    ];
    const transactions = bookingLoyaltyTransactions(orderResources, { service: readService, timePeriod });
    for (const item of transactions) {
      const values = (item.transactionValues ?? []).map((value) => `продукт ${value.product}: +${value.amount}`);
      console.log(`программа ${item.loyaltySystemId}: ${values.join(", ")}`);
    }
    assert.equal(transactions.length, 1, "одна программа — один элемент");
    assert.equal(transactions[0]?.loyaltySystemId, loyaltySystemId);
    assert.deepEqual(transactions[0]?.transactionValues, [{ product: POINTS_PRODUCT, amount: 30 }], "20 + 10 баллов");

    // 6. Части суммы по отдельности: почасовая пропорция у переговорной и «× количество» у кофе.
    const roomOnly = bookingLoyaltyTransactions([{ resource: room, amount: 1 }], { service: readService, timePeriod });
    const coffeeOnly = bookingLoyaltyTransactions([{ resource: coffee, amount: 2 }], {
      service: readService,
      timePeriod,
    });
    assert.equal(roomOnly[0]?.transactionValues?.[0]?.amount, 20, "переговорная: 2 ч × 10");
    assert.equal(coffeeOnly[0]?.transactionValues?.[0]?.amount, 10, "кофе: 2 × 5");

    // 7. Без интервала записи почасовой ресурс начисляет 0, как сервер для дела без дат; кофе от времени не зависит.
    const withoutTime = bookingLoyaltyTransactions(orderResources, { service: readService });
    assert.deepEqual(withoutTime[0]?.transactionValues, [{ product: POINTS_PRODUCT, amount: 10 }], "без времени — 10");

    console.log("loyalty-systems booking transactions — OK");
  } finally {
    // Очистка и при ошибке проверки: ресурсы, затем услуга, затем программа лояльности.
    for (const resourceId of [...resourceIds].reverse()) {
      try {
        await client.resources.delete(resourceId);
      } catch (error) {
        console.error(`cleanup resource ${resourceId}:`, error);
      }
    }
    if (serviceId) {
      try {
        await client.services.delete(serviceId);
      } catch (error) {
        console.error(`cleanup service ${serviceId}:`, error);
      }
    }
    if (loyaltySystemId) {
      try {
        await client.loyalty.systems.delete(loyaltySystemId, { cascade: true, withPinnedItems: false });
      } catch (error) {
        console.error(`cleanup loyalty system ${loyaltySystemId}:`, error);
      }
    }
  }
}

main().catch((error: unknown) => {
  console.error("loyalty-systems booking transactions — FAILED");
  console.error(error);
  process.exit(1);
});
