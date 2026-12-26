/**
 * «Мои записи» гостя без входа: каждый заказ по сохранённой ссылке — одним вызовом bookings.getOrder.
 * Хост хранит за каждой записью только ссылку на заказ, а позже, без сессии мастера, читает каждый заказ одним вызовом
 * `bookings.getOrder` — заказ, его услугу, статус записи для показа (`detail.orderStatus`: «Подтверждена»,
 * «Отменена» … — без своего правила по состоянию заказа и участия) и всё, что с заказом можно сделать
 * (`detail.cancelScope` — что отменит `bookings.cancel`, срок отмены `detail.cancelDeadline` для подписи
 * «Отменить можно до …»). Услугу хост кэширует сам и передаёт снимком (`options.service`): SDK её не перечитывает,
 * поэтому на несколько заказов одной услуги — одно чтение услуги и по одному чтению на заказ (число запросов
 * проверяют модульные тесты SDK). Сессия из результата сразу годится для `bookings.cancel`.
 * Пример создаёт свои услугу и мастера, записывает гостя дважды, проверяет «Мои записи» до и после отмены одной
 * записи и удаляет созданное.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/my-bookings.ts
 * @exampleMutates true
 */
import {
  BookingSlotsLayoutKind,
  BookingWizardStatus,
  BookingWizardStepKind,
  CaseState,
  InformationFieldRequirementType,
  InformationFieldType,
  OrderCancelScope,
  OrderStatus,
  PublicityType,
  ServiceType,
  TorrowClient,
  UsageType,
  type AmountProperties,
  type BookingGetOrderInput,
  type BookingSlot,
  type BookingWizardSession,
  type InformationFieldRequirements,
  type InformationFieldValue,
  type ResourceItemForCreateOrUpdate,
  type ServiceItem,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { ResourceBuilder, ServiceBuilder } from "@torrow/sdk-client/builders";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

/** Длительность записи — 1 час. */
const HOUR_SECONDS = 3600;

/** Срок отмены — за час до начала (настройка услуги `disableCancelMyParticipationBeforeMinutes`). */
const CANCEL_BEFORE_MINUTES = 60;

/** Подписи статуса записи — тексты хоста; правило статуса — SDK (`detail.orderStatus`). */
const statusLabel: Record<OrderStatus, string> = {
  [OrderStatus.AwaitingPayment]: "Ждёт оплаты",
  [OrderStatus.PaymentFailed]: "Не оплачена",
  [OrderStatus.AwaitingConfirmation]: "Ждёт подтверждения",
  [OrderStatus.Offered]: "Подтвердите участие",
  [OrderStatus.Confirmed]: "Подтверждена",
  [OrderStatus.Finished]: "Прошла",
  [OrderStatus.Canceled]: "Отменена",
  [OrderStatus.Rejected]: "Отклонена",
};

/** Записи гостя разнесены минимум на 3 часа: два заказа одного клиента не стоят вплотную. */
const BOOKINGS_GAP_MS = 3 * HOUR_SECONDS * 1000;

/** Поля клиента услуги: имя и email, оба обязательны. */
const clientFields: InformationFieldRequirements = {
  participateFieldRequirementList: [
    {
      participationFieldType: InformationFieldType.FullName,
      participationFieldRequirementType: InformationFieldRequirementType.Required,
      name: "ФИО",
    },
    {
      participationFieldType: InformationFieldType.MainEmail,
      participationFieldRequirementType: InformationFieldRequirementType.Required,
      name: "Email",
    },
  ],
};

/** Ответ гостя на шаг Consumer. Домен example.com почту не доставляет. */
const guestFields: InformationFieldValue[] = [
  {
    participationFieldType: InformationFieldType.FullName,
    name: "ФИО",
    value: "Гость «Моих записей» SDK",
  },
  {
    participationFieldType: InformationFieldType.MainEmail,
    name: "Email",
    value: "sdk-my-bookings@example.com",
  },
];

/** Количество мастера: один человек, одна запись за раз. */
const oneMaster: AmountProperties = {
  measure: 0,
  totalAmount: 1,
  firstValue: 1,
  plusStep: 1,
  minusStep: 1,
  digitsInMeasure: 0,
};

/** Мастер Анна. */
const masterDraft: ResourceItemForCreateOrUpdate = {
  name: "Анна",
  usageType: UsageType.Rent,
  amountProperties: oneMaster,
};

/**
 * Гость записывается на слот по сессии с уже выбранным мастером: время → имя и email → заказ. Хосту после записи нужно
 * сохранить только ссылку на заказ — id заказа и услуги, токен гостя и id его участника (`BookingGetOrderInput`): по ней
 * он позже прочитает заказ без сессии мастера. Токен — секрет гостя, как пароль: хост хранит его сам и в лог не выводит.
 * Сессия мастера — снимок: одна и та же сессия с мастером годится для нескольких записей.
 * Id созданного заказа сразу попадает в `caseIds` — список очистки примера, ещё до проверок сессии: сбой проверки
 * не оставит заказ.
 */
async function bookSlot(
  guest: TorrowClient,
  withMaster: BookingWizardSession,
  slot: BookingSlot,
  caseIds: string[],
): Promise<BookingGetOrderInput> {
  const withTime = await guest.bookings.next(withMaster, {
    kind: BookingWizardStepKind.Time,
    timePeriod: slot,
  });
  const ready = await guest.bookings.next(withTime.session, {
    kind: BookingWizardStepKind.Consumer,
    consumerInformation: { fields: guestFields },
  });
  if (ready.step.status !== BookingWizardStatus.ReadyToCreate) {
    throw new Error(`Ожидался ReadyToCreate, пришёл ${ready.step.status}`);
  }
  const { session } = await guest.bookings.create(ready.session);
  if (!session.caseId) {
    throw new Error("Созданный заказ не содержит id.");
  }
  caseIds.push(session.caseId);
  if (!session.consumerSecurityToken || !session.consumerCaseParticipantId) {
    throw new Error("После создания заказа в сессии нет токена или участника гостя.");
  }

  return {
    caseId: session.caseId,
    serviceId: session.serviceId,
    consumerSecurityToken: session.consumerSecurityToken,
    consumerCaseParticipantId: session.consumerCaseParticipantId,
  };
}

async function main(): Promise<void> {
  // Вход владельца услуги: вспомогательная функция примеров берёт учётную запись из .env, при первом запуске спрашивает
  // код из письма и сохраняет токены в файл. В приложении на её месте — TorrowAuth.connect / loginWithOtp.
  const { client: owner } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/my-bookings" });
  const profileId = (await owner.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один профиль пользователя.");
  }

  let serviceId: string | undefined;
  let resourceId: string | undefined;
  const caseIds: string[] = [];
  try {
    // 1. Владелец: услуга записи на 1 час со сроком отмены за час до начала, рабочий день завтра 09–18 UTC, шаги
    //    «Мастер» → время; мастер Анна в группе «Мастер». Гостю запись доступна только на публичной услуге с
    //    публичными ресурсами.
    const runId = String(Date.now());
    const workBegin = new Date();
    workBegin.setUTCDate(workBegin.getUTCDate() + 1);
    workBegin.setUTCHours(9, 0, 0, 0);
    const workEnd = new Date(workBegin);
    workEnd.setUTCHours(18, 0, 0, 0);
    const serviceDraft: ServiceItemForCreateOrUpdate = {
      name: `SDK мои записи (${runId})`,
      schedule: {
        scheduleRanges: [
          {
            name: "Рабочий день",
            beginning: workBegin,
            ending: workEnd,
          },
        ],
      },
      participateFieldRequirements: clientFields,
      behaviorSettings: { disableCancelMyParticipationBeforeMinutes: CANCEL_BEFORE_MINUTES },
    };
    const built = ServiceBuilder.create(serviceDraft)
      .withType(ServiceType.RegisterOnTime, { defaultDuration: HOUR_SECONDS })
      .addResourceStep({
        key: "master",
        groupName: "Мастер",
        usageType: UsageType.Rent,
      })
      .addTimeStep()
      .build();
    const created = await owner.services.create(built.body, { profileId });
    serviceId = created.id ?? undefined;
    if (!serviceId) {
      throw new Error("Созданная услуга не содержит id.");
    }
    const masterGroupId = built.resourceGroupIds.master;
    const masterBody = ResourceBuilder.create({
      ...masterDraft,
      name: `${masterDraft.name} (${runId})`,
    })
      .attachToService(created, masterGroupId)
      .build().body;
    const master = await owner.resources.create(masterBody, {
      profileId,
      parentId: serviceId,
    });
    resourceId = master.id ?? undefined;
    if (!resourceId) {
      throw new Error("Созданный ресурс не содержит id.");
    }
    await owner.resources.updatePublicity(resourceId, PublicityType.PublicAvailable);
    await owner.services.updatePublicity(serviceId, PublicityType.PublicAvailable);
    console.log(
      JSON.stringify({
        serviceId,
        resourceId,
      }),
    );

    // 2. Гость выбирает мастера и записывается дважды на завтра: первый свободный слот и слот на 3 часа позже. Гость
    //    читает услугу сам: копия владельца несёт его роль. Хост сохраняет только ссылки на заказы (например, в
    //    localStorage браузера).
    const guest = new TorrowClient({});
    const guestService = await guest.services.get(serviceId);
    const started = await guest.bookings.start({ service: guestService });
    const withMaster = await guest.bookings.next(started.session, {
      kind: BookingWizardStepKind.Resource,
      resourceGroupId: masterGroupId,
      resources: [{ resourceId }],
    });
    const layout = await guest.bookings.listSlots(withMaster.session, {
      layout: BookingSlotsLayoutKind.Flat,
      searchPeriod: {
        from: workBegin,
        to: workEnd,
      },
    });
    const slots = layout.layout === BookingSlotsLayoutKind.Flat ? layout.slots : [];
    const firstSlot = slots[0];
    const secondSlot =
      firstSlot && slots.find((slot) => slot.from.getTime() >= firstSlot.from.getTime() + BOOKINGS_GAP_MS);
    if (!firstSlot || !secondSlot) {
      throw new Error("Нет двух свободных слотов в рабочем дне услуги.");
    }
    const savedOrders: BookingGetOrderInput[] = [];
    for (const slot of [firstSlot, secondSlot]) {
      savedOrders.push(await bookSlot(guest, withMaster.session, slot, caseIds));
    }
    console.log(`гость записан дважды: ${firstSlot.from.toISOString()} и ${secondSlot.from.toISOString()} — OK`);

    // 3. Позже, без сессии мастера: «Мои записи» по сохранённым ссылкам, новый клиент без входа. Кэш услуг хоста: первый
    //    заказ читает услугу (`getOrder` без снимка), следующие передают её снимком — SDK её не перечитывает, и заказ
    //    стоит одного запроса (участники не читаются: у услуги нет оплаты). Подписи статуса и кнопки отмены — по готовым
    //    полям детали, без своих правил: статус записи — `orderStatus` (запись без оплаты и подтверждения —
    //    `Confirmed`), `cancelScope` и `cancelDeadline` считаются одним правилом и не расходятся.
    const later = new TorrowClient({});
    const services = new Map<string, ServiceItem>();
    for (const ref of savedOrders) {
      const cached = ref.serviceId ? services.get(ref.serviceId) : undefined;
      const { service, caseItem, detail } = await later.bookings.getOrder(ref, { service: cached });
      if (service.id) {
        services.set(service.id, service);
      }
      const begin = caseItem.beginDate ? new Date(caseItem.beginDate) : undefined;
      const expectedDeadline = begin && new Date(begin.getTime() - CANCEL_BEFORE_MINUTES * 60_000);
      if (
        detail.cancelScope !== OrderCancelScope.WholeOrder ||
        detail.cancelDeadline?.getTime() !== expectedDeadline?.getTime()
      ) {
        throw new Error(`Заказ ${ref.caseId}: ожидалась отмена до ${expectedDeadline?.toISOString()}.`);
      }
      if (detail.orderStatus !== OrderStatus.Confirmed) {
        throw new Error(`Заказ ${ref.caseId}: ожидался статус Confirmed, пришёл ${detail.orderStatus}.`);
      }
      const label = detail.cancelDeadline ? `Отменить можно до ${detail.cancelDeadline.toISOString()}` : "Отменить";
      console.log(`  запись ${begin?.toISOString()}: «${statusLabel[detail.orderStatus]}», «${label}»`);
    }

    console.log(
      `«Мои записи»: ${savedOrders.length} записи со сроком отмены, вторая прочитана со снимком услуги из кэша хоста — OK`,
    );

    // 4. Гость отменяет первую запись: сессия из результата `getOrder` (заказ, услуга, токен и участник) сразу годится
    //    для `bookings.cancel`. Гость — единственный клиент заказа (`cancelScope: wholeOrder`): заказ отменяется целиком.
    const first = await later.bookings.getOrder(savedOrders[0]!, { service: services.get(serviceId) });
    const { caseItem: canceled } = await later.bookings.cancel(first.session, { userMessage: "Планы изменились" });
    if (canceled.caseState !== CaseState.Canceled) {
      throw new Error(`После отмены ожидался заказ Canceled, пришёл ${canceled.caseState}`);
    }

    // 5. «Мои записи» после отмены: отменённая запись — «Отменена» (`OrderStatus.Canceled`) и отменить её уже нельзя
    //    (`cancelScope: notAllowed`), вторая не изменилась.
    const afterCancel = await later.bookings.getOrder(savedOrders[0]!, { service: services.get(serviceId) });
    const stillBooked = await later.bookings.getOrder(savedOrders[1]!, { service: services.get(serviceId) });
    if (
      afterCancel.caseItem.caseState !== CaseState.Canceled ||
      afterCancel.detail.orderStatus !== OrderStatus.Canceled ||
      afterCancel.detail.cancelScope !== OrderCancelScope.NotAllowed
    ) {
      throw new Error("Отменённая запись: ожидались Canceled, статус Canceled и cancelScope: notAllowed.");
    }
    if (
      stillBooked.caseItem.caseState === CaseState.Canceled ||
      stillBooked.detail.orderStatus === OrderStatus.Canceled ||
      stillBooked.detail.cancelScope !== OrderCancelScope.WholeOrder
    ) {
      throw new Error("Вторая запись не должна была измениться.");
    }
    console.log(
      `после отмены первой записи: «${statusLabel[afterCancel.detail.orderStatus]}» без кнопки отмены, вторая — ` +
        `«${statusLabel[stillBooked.detail.orderStatus]}» и отменяется по-прежнему — OK`,
    );

    console.log("bookings my-bookings — OK");
  } finally {
    // Очистка и при ошибке сценария: заказы (отмена — если ещё не отменены, и удаление владельцем услуги), мастер,
    // услуга. Ошибка очистки выводится, но не скрывает первичную ошибку сценария.
    for (const caseId of caseIds) {
      try {
        const order = await owner.cases.get(caseId);
        if (order.caseState !== CaseState.Canceled) {
          await owner.cases.cancelCase(caseId, { userMessage: "Очистка временного SDK-примера" });
        }
        await owner.cases.delete(caseId);
      } catch (error) {
        console.error(`cleanup case ${caseId}:`, error);
      }
    }
    if (resourceId) {
      try {
        await owner.resources.delete(resourceId);
      } catch (error) {
        console.error(`cleanup resource ${resourceId}:`, error);
      }
    }
    if (serviceId) {
      try {
        await owner.services.delete(serviceId);
      } catch (error) {
        console.error(`cleanup service ${serviceId}:`, error);
      }
    }
  }
}

main().catch((error: unknown) => {
  console.error("bookings my-bookings — FAILED");
  console.error(error);
  process.exit(1);
});
