/**
 * «Цена от» кандидатов шага ресурса до выбора времени (resourceMinimumPrice) и цена записи после выбора времени
 * (bookings.estimatePrice). У мастера Анны тариф по умолчанию 700 и утренний 300, у Ивана — только вечерний 300 с
 * надбавкой 15: до выбора времени список показывает «от 300» и «от 315», оценка записи к Анне — «от 300», а запись на
 * полдень стоит 700.
 * Пример создаёт свои услугу и ресурсы, проверяет суммы и удаляет созданное.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/price-from.ts
 * @exampleMutates true
 */
import { strict as assert } from "node:assert";
import {
  BookingPriceAccuracy,
  BookingSlotsLayoutKind,
  BookingWizardStepKind,
  defaultResourceAmount,
  resourceMinimumPrice,
  ServiceType,
  UsageType,
  type AmountProperties,
  type ResourceItemForCreateOrUpdate,
  type Schedule,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { ResourceBuilder, ServiceBuilder } from "@torrow/sdk-client/builders";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../../_shared/service-client-fields.js";

/** Длительность записи и единица тарификации мастера — 1 час. */
const HOUR_SECONDS = 3600;

/**
 * Тариф по расписанию — ежедневный блок `startHour`–`endHour` UTC. Расписания тарифов SDK и сервер разворачивают в
 * UTC; первый блок в прошлом не мешает: cron повторяет его каждый день.
 */
function dailyTariffSchedule(startHour: number, endHour: number): Schedule {
  return {
    scheduleRanges: [
      {
        beginning: new Date(Date.UTC(2025, 0, 1, startHour)),
        ending: new Date(Date.UTC(2025, 0, 1, endHour)),
        recurringConditions: { cron: `0 ${startHour} * * *` },
      },
    ],
  };
}

/** Количество мастера: один человек, одна запись за раз. */
const oneMaster: AmountProperties = {
  measure: 0,
  totalAmount: 1,
  firstValue: 1,
  plusStep: 1,
  minusStep: 1,
  digitsInMeasure: 0,
};

/** Анна: тариф по умолчанию 700 (без расписания) и утренний 06–10 UTC 300 — «цена от» 300. */
const annaDraft: ResourceItemForCreateOrUpdate = {
  name: "Анна",
  usageType: UsageType.Rent,
  duration: HOUR_SECONDS,
  amountProperties: oneMaster,
  priceInfo: {
    settings: [
      { priceProperties: { currencyCode: "RUB", salePrice: 700 } },
      { priceProperties: { currencyCode: "RUB", salePrice: 300 }, schedule: dailyTariffSchedule(6, 10) },
    ],
  },
};

/** Иван: только вечерний тариф 16–20 UTC 300 с надбавкой 15, тарифа по умолчанию нет — «цена от» 315. */
const ivanDraft: ResourceItemForCreateOrUpdate = {
  name: "Иван",
  usageType: UsageType.Rent,
  duration: HOUR_SECONDS,
  amountProperties: oneMaster,
  priceInfo: {
    settings: [
      {
        priceProperties: { currencyCode: "RUB", salePrice: 300, takePrice: 15 },
        schedule: dailyTariffSchedule(16, 20),
      },
    ],
  },
};

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/bookings-price-from" });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один профиль пользователя.");
  }

  let serviceId: string | undefined;
  const resourceIds: string[] = [];
  try {
    // 1. Услуга записи к мастеру на 1 час: рабочий день завтра 09–18 UTC, шаги «мастер» → «время».
    const runId = String(Date.now());
    const workBegin = new Date();
    workBegin.setUTCDate(workBegin.getUTCDate() + 1);
    workBegin.setUTCHours(9, 0, 0, 0);
    const workEnd = new Date(workBegin);
    workEnd.setUTCHours(18, 0, 0, 0);
    const serviceDraft: ServiceItemForCreateOrUpdate = {
      name: `SDK цена от (${runId})`,
      schedule: { scheduleRanges: [{ name: "Рабочий день", beginning: workBegin, ending: workEnd }] },

      // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
      participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
    };
    const built = ServiceBuilder.create(serviceDraft)
      .withType(ServiceType.RegisterOnTime, { defaultDuration: HOUR_SECONDS })
      .addResourceStep({ key: "master", groupName: "Мастер", usageType: UsageType.Rent })
      .addTimeStep()
      .build();
    const service = await client.services.create(built.body, { profileId });
    serviceId = service.id ?? undefined;
    if (!serviceId) {
      throw new Error("Созданная услуга не содержит id.");
    }
    const masterGroupId = built.resourceGroupIds.master;

    // 2. Мастера с тарифами, сразу связанные с группой услуги.
    for (const draft of [annaDraft, ivanDraft]) {
      const body = ResourceBuilder.create({ ...draft, name: `${draft.name} (${runId})` })
        .attachToService(service, masterGroupId)
        .build().body;
      const resource = await client.resources.create(body, { profileId, parentId: serviceId });
      if (!resource.id) {
        throw new Error(`Созданный мастер ${draft.name} не содержит id.`);
      }
      resourceIds.push(resource.id);
    }
    const [annaId, ivanId] = resourceIds as [string, string];

    // 3. Мастер записи: первый шаг — выбор мастера, время ещё не выбрано.
    const started = await client.bookings.start({ service });
    assert.equal(started.step.kind, BookingWizardStepKind.Resource, "первый шаг — мастер");

    // 4. Кандидаты шага и «цена от» у каждого. resourceMinimumPrice — чистая функция по строке списка, без запросов:
    // наименьший тариф с надбавкой, как превью ресурса в приложении. Как превью, передаём длительность услуги (у
    // почасового мастера цена — длительность записи / длительность мастера единиц), количество строки по умолчанию и
    // услугу (тег скидки карты; карты в примере нет). Это не цена записи. «от» перед ценой — только когда тарифов
    // несколько (hasSeveralTariffs), как в приложении.
    const durationSec = started.session.service?.sessionDurationProperties?.defaultDuration ?? 0;
    const candidates = await client.bookings.listResources(started.session, { resourceGroupId: masterGroupId });
    const priceFrom = new Map(
      candidates.items.map((view) => [
        view.itemObject?.id,
        resourceMinimumPrice(view, { durationSec, amount: defaultResourceAmount(view), service }),
      ]),
    );
    for (const view of candidates.items) {
      const from = priceFrom.get(view.itemObject?.id);
      const prefix = from?.hasSeveralTariffs ? "от " : "";
      console.log(`${view.name}: ${prefix}${from?.salePrice} ${from?.currencyCode ?? ""}`.trim());
    }

    // Запись — 1 час, мастер тарифицируется часом: одна единица. У Анны два тарифа — «от 300»; у Ивана один — «315»
    // без «от» (надбавка входит в сумму).
    assert.equal(durationSec, HOUR_SECONDS, "длительность услуги — 1 час");
    assert.deepEqual(
      priceFrom.get(annaId),
      { salePrice: 300, priceBeforeLoyalty: 300, takePrice: 0, currencyCode: "RUB", hasSeveralTariffs: true },
      "Анна: от 300",
    );
    assert.deepEqual(
      priceFrom.get(ivanId),
      { salePrice: 315, priceBeforeLoyalty: 315, takePrice: 15, currencyCode: "RUB", hasSeveralTariffs: false },
      "Иван: 315",
    );

    // 5. Выбор Анны строкой списка (снимок избавляет мастер и оценку от повторного чтения ресурса).
    const annaView = candidates.items.find((view) => view.itemObject?.id === annaId);
    assert.ok(annaView, "Анна есть среди кандидатов");
    const withAnna = await client.bookings.next(started.session, {
      kind: BookingWizardStepKind.Resource,
      resourceGroupId: masterGroupId,
      resources: [{ resourceId: annaId, amount: 1, resource: annaView }],
    });
    assert.equal(withAnna.step.kind, BookingWizardStepKind.Time, "следующий шаг — время");

    // 6. Оценка до выбора времени — нижняя граница «от …»: время ещё выберут, поэтому точность preliminaryMinimum, а
    // итог — самый дешёвый тариф на длительность слота (час Анны утром — 300). Показывайте его с подписью «от».
    const { price: withoutTime } = await client.bookings.estimatePrice(withAnna.session);
    console.log(`без времени: от ${withoutTime.total} (${withoutTime.accuracy})`);
    assert.equal(withoutTime.total, 300, "без времени — от 300");
    assert.equal(withoutTime.accuracy, BookingPriceAccuracy.PreliminaryMinimum, "без времени — нижняя граница");

    // 7. Свободный слот на полдень: 12:00 UTC вне утреннего тарифа, час Анны стоит 700 по умолчанию.
    const layout = await client.bookings.listSlots(withAnna.session, {
      layout: BookingSlotsLayoutKind.Flat,
      searchPeriod: { from: workBegin, to: workEnd },
    });
    const slots = layout.layout === BookingSlotsLayoutKind.Flat ? layout.slots : [];
    const noon = slots.find((slot) => slot.from.getUTCHours() === 12 && slot.from.getUTCMinutes() === 0);
    if (!noon) {
      throw new Error(`Нет свободного слота на 12:00 UTC: ${JSON.stringify(slots.map((slot) => slot.from))}.`);
    }
    const withTime = await client.bookings.next(withAnna.session, {
      kind: BookingWizardStepKind.Time,
      timePeriod: noon,
    });

    // 8. Оценка с выбранным временем — окно записи делится между тарифами; здесь весь час — тариф по умолчанию.
    const { price: atNoon } = await client.bookings.estimatePrice(withTime.session);
    console.log(`12:00 UTC: ${atNoon.total} ${atNoon.currencyCode ?? ""} (${atNoon.accuracy})`.trim());
    assert.equal(atNoon.total, 700, "полдень — тариф по умолчанию");
    assert.equal(atNoon.accuracy, BookingPriceAccuracy.Complete, "время выбрано — оценка полная");
    assert.ok(withoutTime.total <= atNoon.total, "«от …» до выбора времени не больше суммы со временем");

    // Заказ пример не создаёт: «цена от» и оценка — только показ, сервер посчитает цену заново при create.
    console.log("bookings price-from — OK");
  } finally {
    // Очистка и при ошибке проверки: сначала мастера, затем услуга.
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
  }
}

main().catch((error: unknown) => {
  console.error("bookings price-from — FAILED");
  console.error(error);
  process.exit(1);
});
