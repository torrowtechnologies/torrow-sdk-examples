/**
 * «Будет начислено» рядом с ценой в мастере записи (bookingLoyaltyTransactions и bookings.estimatePrice).
 * Операции программы лояльности считаются по выбору мастера: аренда переговорной (500 ₽ и +10 баллов за час) на
 * 2 часа и два кофе (100 ₽ и +5 баллов за штуку) — к оплате 1200 ₽, будет начислено 2 × 10 + 2 × 5 = 30 баллов.
 * Пример создаёт свои программу лояльности, услугу и ресурсы, проходит мастер до выбора ресурсов и времени, заказ не
 * создаёт и удаляет созданное.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/loyalty-transactions.ts
 * @exampleMutates true
 */
import { strict as assert } from "node:assert";
import {
  AnyoneAccess,
  BookingPriceAccuracy,
  BookingWizardStepKind,
  bookingLoyaltyTransactions,
  LoyaltyCardIssueType,
  LoyaltyCardUpdateKeyInformation,
  LoyaltyCardUpdateNonKeyInformation,
  ServiceType,
  UsageType,
  type BookingLoyaltyTransactionsResource,
  type LoyaltySystemItemForCreateOrUpdate,
  type LoyaltyTransactionProperties,
  type ResourceItemForCreateOrUpdate,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { ResourceBuilder, ServiceBuilder } from "@torrow/sdk-client/builders";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../../_shared/service-client-fields.js";

/** Единица тарификации переговорной — 1 час. */
const HOUR_SECONDS = 3600;
/** Номер продукта программы, в котором считаются баллы. */
const POINTS_PRODUCT = 1;

/** Программа лояльности с одним продуктом «Баллы»; остальное — дефолты формы создания приложения Torrow. */
const loyaltySystemDraft: LoyaltySystemItemForCreateOrUpdate = {
  name: "SDK баллы в мастере записи",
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
    userAgent: "torrow-sdk-ts/examples/bookings-loyalty-transactions",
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

    // 2. Услуга аренды (произвольная длительность — длину записи выбирает клиент): рабочий день завтра 09–18 UTC,
    // шаги «переговорная» → «кофе» → «время».
    const workBegin = new Date();
    workBegin.setUTCDate(workBegin.getUTCDate() + 1);
    workBegin.setUTCHours(9, 0, 0, 0);
    const workEnd = new Date(workBegin);
    workEnd.setUTCHours(18, 0, 0, 0);
    const serviceDraft: ServiceItemForCreateOrUpdate = {
      name: `SDK будет начислено (${runId})`,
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
    const roomGroupId = built.resourceGroupIds.room;
    const coffeeGroupId = built.resourceGroupIds.coffee;

    // 3. Ресурсы с ценой и операциями программы — и то и другое за единицу: у переговорной единица — час
    // (`duration`), у кофе — штука.
    const operations = (points: number): LoyaltyTransactionProperties[] => [
      { loyaltySystemId, isNewSubscription: false, transactionValues: [{ product: POINTS_PRODUCT, amount: points }] },
    ];
    const roomDraft: ResourceItemForCreateOrUpdate = {
      name: `Переговорная (${runId})`,
      usageType: UsageType.Rent,
      duration: HOUR_SECONDS,
      priceInfo: { settings: [{ priceProperties: { currencyCode: "RUB", salePrice: 500 } }] },
      loyaltyTransactionPropertiesList: operations(10),
    };
    const coffeeDraft: ResourceItemForCreateOrUpdate = {
      name: `Кофе (${runId})`,
      usageType: UsageType.Sale,
      amountProperties: { measure: 0, totalAmount: 20, firstValue: 1, plusStep: 1, minusStep: 1, digitsInMeasure: 0 },
      priceInfo: { settings: [{ priceProperties: { currencyCode: "RUB", salePrice: 100 } }] },
      loyaltyTransactionPropertiesList: operations(5),
    };
    const drafts = [
      { draft: roomDraft, groupId: roomGroupId },
      { draft: coffeeDraft, groupId: coffeeGroupId },
    ];
    for (const { draft, groupId } of drafts) {
      const body = ResourceBuilder.create(draft).attachToService(service, groupId).build().body;
      const resource = await client.resources.create(body, { profileId, parentId: serviceId });
      if (!resource.id) {
        throw new Error(`Созданный ресурс ${draft.name} не содержит id.`);
      }
      resourceIds.push(resource.id);
    }
    const [roomId, coffeeId] = resourceIds as [string, string];

    // 4. Мастер записи: переговорная × 1 строкой списка кандидатов. Строка — снимок ресурса: мастер кладёт его в
    // `session.resourcesById`, и оценка цены и расчёт операций не читают ресурс повторно.
    const started = await client.bookings.start({ service });
    assert.equal(started.step.kind, BookingWizardStepKind.Resource, "первый шаг — переговорная");
    const rooms = await client.bookings.listResources(started.session, { resourceGroupId: roomGroupId });
    const roomView = rooms.items.find((view) => view.itemObject?.id === roomId);
    assert.ok(roomView, "переговорная есть среди кандидатов");
    const withRoom = await client.bookings.next(started.session, {
      kind: BookingWizardStepKind.Resource,
      resourceGroupId: roomGroupId,
      resources: [{ resourceId: roomId, amount: 1, resource: roomView }],
    });

    // 5. Кофе × 2.
    assert.equal(withRoom.step.kind, BookingWizardStepKind.Resource, "второй шаг — кофе");
    const coffees = await client.bookings.listResources(withRoom.session, { resourceGroupId: coffeeGroupId });
    const coffeeView = coffees.items.find((view) => view.itemObject?.id === coffeeId);
    assert.ok(coffeeView, "кофе есть среди кандидатов");
    const withCoffee = await client.bookings.next(withRoom.session, {
      kind: BookingWizardStepKind.Resource,
      resourceGroupId: coffeeGroupId,
      resources: [{ resourceId: coffeeId, amount: 2, resource: coffeeView }],
    });

    // 6. Время: у аренды длину выбирает клиент — завтра 10:00–12:00 UTC, 2 часа внутри рабочего дня.
    assert.equal(withCoffee.step.kind, BookingWizardStepKind.Time, "третий шаг — время");
    const from = new Date(workBegin);
    from.setUTCHours(10);
    const withTime = await client.bookings.next(withCoffee.session, {
      kind: BookingWizardStepKind.Time,
      timePeriod: { from, to: new Date(from.getTime() + 2 * HOUR_SECONDS * 1000) },
    });

    // 7. Предварительная цена: переговорная 2 ч × 500 + кофе 2 × 100.
    const { session, price } = await client.bookings.estimatePrice(withTime.session);
    console.log(`к оплате: ${price.total} ${price.currencyCode ?? ""} (${price.accuracy})`.trim());
    assert.equal(price.total, 1200, "1000 + 200");
    assert.equal(price.accuracy, BookingPriceAccuracy.Complete, "время выбрано — оценка полная");

    // 8. Вход расчёта операций из сессии: строки выбора с конкретным ресурсом (у «любого» ресурса операций не знаем),
    // снимок — из `session.resourcesById`, количество — из строки. Интервал — выбранное время, услуга — из сессии.
    const orderResources: BookingLoyaltyTransactionsResource[] = [];
    for (const row of session.selection.resources ?? []) {
      const snapshot = row.resourceId ? session.resourcesById?.[row.resourceId] : undefined;
      if (snapshot) {
        orderResources.push({ resource: snapshot, amount: row.amount ?? 0 });
      }
    }
    const transactions = bookingLoyaltyTransactions(orderResources, {
      service: session.service,
      timePeriod: session.selection.timePeriod,
    });

    // 9. «Будет начислено» рядом с ценой: переговорная 2 ч / 1 ч × 10, кофе 5 × 2, одним продуктом программы.
    for (const item of transactions) {
      const values = (item.transactionValues ?? []).map((value) => `+${value.amount} (продукт ${value.product})`);
      console.log(`будет начислено по программе ${item.loyaltySystemId}: ${values.join(", ")}`);
    }
    assert.equal(transactions.length, 1, "одна программа — один элемент");
    assert.equal(transactions[0]?.loyaltySystemId, loyaltySystemId);
    assert.deepEqual(transactions[0]?.transactionValues, [{ product: POINTS_PRODUCT, amount: 30 }], "20 + 10 баллов");

    // Заказ пример не создаёт: цена и баллы — только показ; при регистрации участника сервер начислит баллы сам.
    console.log("bookings loyalty-transactions — OK");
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
  console.error("bookings loyalty-transactions — FAILED");
  console.error(error);
  process.exit(1);
});
