import {
  BookingSlotsLayoutKind,
  BookingWizardStatus,
  BookingWizardStepKind,
  ServiceType,
  SessionPrecisionType,
  type BookingInputRequiredStep,
  type BookingResourceChoiceRow,
  type BookingSlot,
  type BookingSlotsLayout,
  type BookingWizardPaymentChoice,
  type BookingWizardResult,
  type BookingWizardSession,
  type CaseItem,
  type TorrowClient,
} from "@torrow/sdk-client";
import {
  DemoBookingTimePick,
  requireExampleId,
  resolveDemoProfileId,
  type CreatedDemoService,
  type DemoBookingChoice,
  type DemoBookingPlan,
} from "./demo-service.js";
import { EXAMPLE_CLIENT_FIELD_VALUES } from "./service-client-fields.js";
import { throughJson } from "./wizard-host.js";

/** Кто записывается через мастер в примере. */
export enum DemoBookingCaller {
  /**
   * Владелец, создавший услугу: мастер стартует со снимком услуги из `createDemoService`. Он администратор услуги —
   * участник заказа уходит без профиля, клиент указан полями.
   */
  Owner = "owner",
  /** Другой пользователь с access token: услугу читает сам (свои права и профиль), клиент — его профиль. */
  User = "user",
  /** Гость без access token: услугу читает сам, профиль клиента не выбирается. */
  Guest = "guest",
}

export interface BookViaWizardOptions {
  /** Кто записывается; по умолчанию — владелец услуги (`Owner`). */
  caller?: DemoBookingCaller;
  /** Rent/AutoRent DateTime: длина интервала; default 60. */
  intervalMinutes?: number;
  /** Rent Date: длина в днях; default 1. */
  intervalDays?: number;
  /**
   * Явный интервал (например begin/end успешного заказа для overlap/alt на том же окне).
   * Иначе plan time / firstSlot / Rent desired window.
   */
  timePeriod?: { from: Date; to: Date };
  /**
   * Ключи групп, на шаг которых хост отвечает «любой ресурс» (`{ any: true }`) вместо ресурса из plan. Шаг такой группы
   * должен прийти с `detail.anyResourceAllowed: true`, иначе — ошибка примера.
   */
  anyResourceGroupKeys?: readonly string[];
}

export interface BookViaWizardResult {
  /**
   * Session после create и post-create `next` (Completed или PaymentRequired).
   * caseId и consumerSecurityToken уже на session.
   */
  session: BookingWizardSession;
  /** Созданный заказ из результата `bookings.create` (`caseItem`). */
  caseItem: CaseItem;
  /** Интервал, ушедший в next(timePeriod) — для overlap/alt verify. */
  timePeriod?: { from: Date; to: Date };
}

/** Первый свободный слот раскладки `listSlots` (по частям дня, по дням или плоско). */
export function pickFirstSlot(layout: BookingSlotsLayout): { from: Date; to: Date } | undefined {
  if (layout.layout === BookingSlotsLayoutKind.ByDayPart) {
    return layout.days[0]?.parts.find((p) => p.slots.length > 0)?.slots[0];
  }
  if (layout.layout === BookingSlotsLayoutKind.ByDay) {
    return layout.days[0]?.slots[0];
  }

  return layout.slots[0];
}

/**
 * Аренда: первый интервал из идущих подряд слотов `listSlots` длиной не меньше `minMs` — как пользователь отмечает на
 * экране первую и последнюю ячейку блока. Слот с `joinsPrevious` продолжает блок, без него — начинает новый.
 */
export function pickConsecutiveSlots(
  slots: readonly BookingSlot[],
  minMs: number,
): { from: Date; to: Date } | undefined {
  let first: BookingSlot | undefined;
  for (const slot of slots) {
    if (!first || !slot.joinsPrevious) {
      first = slot;
    }
    if (slot.to.getTime() - first.from.getTime() >= minMs) {
      return { from: first.from, to: slot.to };
    }
  }

  return undefined;
}

/** Суточная аренда: первые `count` слотов `listSlots` подряд (сутки проживания с `joinsPrevious`). */
export function pickConsecutiveSlotCount(
  slots: readonly BookingSlot[],
  count: number,
): { from: Date; to: Date } | undefined {
  let block: BookingSlot[] = [];
  for (const slot of slots) {
    block = slot.joinsPrevious ? [...block, slot] : [slot];
    if (block.length === count) {
      return { from: block[0]!.from, to: slot.to };
    }
  }

  return undefined;
}

/**
 * Слот переноса созданного заказа: первый свободный слот `listSlots` по сессии с заказом, который начинается позже
 * текущего начала заказа, в окне `days` суток от начала заказа. Без такого слота — ошибка примера.
 */
export async function pickLaterRescheduleSlot(
  client: TorrowClient,
  session: BookingWizardSession,
  days = 3,
): Promise<{ from: Date; to: Date }> {
  const current = session.selection.timePeriod;
  if (!current) {
    throw new Error("В сессии с заказом нет времени заказа.");
  }
  const layout = await client.bookings.listSlots(session, {
    searchPeriod: { from: current.from, to: new Date(current.from.getTime() + days * 24 * 60 * 60 * 1000) },
    layout: BookingSlotsLayoutKind.Flat,
  });
  const slots = layout.layout === BookingSlotsLayoutKind.Flat ? layout.slots : [];
  const later = slots.find((slot) => slot.from.getTime() > current.from.getTime());
  if (!later) {
    throw new Error("Нет свободного слота для переноса после текущего времени заказа.");
  }

  return { from: later.from, to: later.to };
}

function planResourceChoice(
  created: CreatedDemoService,
  plan: DemoBookingPlan,
  resourceGroupId: string,
): BookingResourceChoiceRow[] {
  const groupKey = [...created.groupIds].find(([, id]) => id === resourceGroupId)?.[0];
  if (!groupKey) {
    throw new Error(`Неизвестная группа шага: ${resourceGroupId}.`);
  }
  const choices = plan.filter(
    (c): c is Extract<DemoBookingChoice, { kind: BookingWizardStepKind.Resource }> =>
      c.kind === BookingWizardStepKind.Resource && c.groupKey === groupKey,
  );

  // Группа без ресурса в plan — пропуск (`resources: []`): так проходится необязательная группа (minResources = 0);
  // у обязательной мастер откажет `ResourceChoiceOutOfRange`.
  if (!choices.length) {
    return [];
  }

  return choices.map((choice) => {
    const entry = created.resources.get(choice.resourceKey);
    if (!entry) {
      throw new Error(`Ресурс плана не создан: ${choice.resourceKey}.`);
    }
    const resourceId = requireExampleId(entry.item, choice.resourceKey);

    // Снимок из createDemoService → session.resourcesById без get.
    return {
      resourceId,
      amount: choice.amount ?? 1,
      resource: entry.item,
    };
  });
}

function planPaymentChoice(created: CreatedDemoService, plan: DemoBookingPlan): BookingWizardPaymentChoice {
  const payment = plan.find(
    (c): c is Extract<DemoBookingChoice, { kind: BookingWizardStepKind.Payment }> =>
      c.kind === BookingWizardStepKind.Payment,
  );
  if (!payment) {
    throw new Error("Шаг payment, но в plan нет payment-выбора.");
  }
  const entry = created.resources.get(payment.resourceKey);
  if (!entry) {
    throw new Error(`Способ оплаты не создан: ${payment.resourceKey}.`);
  }

  return {
    kind: BookingWizardStepKind.Payment,
    paymentResourceId: requireExampleId(entry.item, payment.resourceKey),
    paymentResource: entry.item,
  };
}

async function resolveWizardTimePeriod(
  client: TorrowClient,
  created: CreatedDemoService,
  plan: DemoBookingPlan,
  session: BookingWizardSession,
  options?: BookViaWizardOptions,
): Promise<{ from: Date; to: Date }> {
  if (options?.timePeriod) {
    return options.timePeriod;
  }
  const explicit = plan.find(
    (
      choice,
    ): choice is Extract<
      DemoBookingChoice,
      { kind: BookingWizardStepKind.Time; timePeriod: { from: Date; to: Date } }
    > => choice.kind === BookingWizardStepKind.Time && "timePeriod" in choice,
  );
  if (explicit) {
    return explicit.timePeriod;
  }

  const wantsFirstSlot = plan.some(
    (choice) =>
      choice.kind === BookingWizardStepKind.Time && "pick" in choice && choice.pick === DemoBookingTimePick.FirstSlot,
  );
  if (!wantsFirstSlot) {
    throw new Error("Time-шаг без timePeriod/firstSlot в plan.");
  }

  const rent = created.spec.serviceType === ServiceType.Rent || created.spec.serviceType === ServiceType.AutoRent;

  // Почасовая аренда: ячейки listSlots подряд нужной длины, как пользователь отмечает их на экране.
  if (rent && created.spec.sessionPrecisionType !== SessionPrecisionType.Date) {
    const layout = await client.bookings.listSlots(throughJson(session), {
      searchPeriod: { from: created.window.scheduleBeginning, to: created.window.scheduleEnding },
      layout: BookingSlotsLayoutKind.Flat,
    });
    const minutes = options?.intervalMinutes ?? 60;
    const interval =
      layout.layout === BookingSlotsLayoutKind.Flat ? pickConsecutiveSlots(layout.slots, minutes * 60_000) : undefined;
    if (!interval) {
      throw new Error(`Нет ${minutes} минут свободного времени подряд в окне услуги.`);
    }

    return interval;
  }

  // Суточная аренда: сутки проживания listSlots подряд — моменты заезда и выезда считает SDK.
  if (rent) {
    const layout = await client.bookings.listSlots(throughJson(session), {
      searchPeriod: { from: created.window.scheduleBeginning, to: created.window.scheduleEnding },
      layout: BookingSlotsLayoutKind.Flat,
    });
    const days = options?.intervalDays ?? 1;
    const interval =
      layout.layout === BookingSlotsLayoutKind.Flat ? pickConsecutiveSlotCount(layout.slots, days) : undefined;
    if (!interval) {
      throw new Error(`Нет ${days} свободных суток подряд в окне услуги.`);
    }

    return interval;
  }

  const slot = pickFirstSlot(
    await client.bookings.listSlots(throughJson(session), {
      searchPeriod: {
        from: created.window.scheduleBeginning,
        to: created.window.scheduleEnding,
      },
      maxSlots: 20,
    }),
  );
  if (slot) {
    return slot;
  }

  const from = new Date(created.window.scheduleBeginning);
  from.setUTCHours(10, 0, 0, 0);

  return { from, to: new Date(from.getTime() + 30 * 60 * 1000) };
}

/** Пара «session + шаг», которую возвращают `bookings.start` и `bookings.next`. */
type WizardState = BookingWizardResult;

/**
 * Старт мастера от профиля примера; Blocked на старте — ошибка. Не владелец (`caller`) стартует по `serviceId`: снимок
 * услуги владельца несёт его права и профиль (`personalInfo`), а мастер берёт их из услуги сессии.
 */
async function startWizard(
  client: TorrowClient,
  created: CreatedDemoService,
  caller: DemoBookingCaller = DemoBookingCaller.Owner,
): Promise<WizardState> {
  const input = caller === DemoBookingCaller.Owner ? { service: created.service } : { serviceId: created.serviceId };

  // Профиль клиента — владелец записи; не кладём в DemoBookingPlan. У гостя профиля нет; владелец услуги — её
  // администратор: он записывает клиента без своего профиля и профиль не выбирает (иначе ConsumerProfileNotAllowed).
  const state =
    caller === DemoBookingCaller.User
      ? await client.bookings.start(input, {
          choice: { kind: BookingWizardStepKind.Consumer, profileId: await resolveDemoProfileId(client) },
        })
      : await client.bookings.start(input);
  if (state.step.status === BookingWizardStatus.Blocked) {
    throw new Error(`start Blocked: ${state.step.detail.reason}`);
  }

  return state;
}

/**
 * Ответ на шаг InputRequired до создания заказа (Resource / Time / Payment / Consumer) по plan.
 * `timePeriod` заполнен, только если отвечали на шаг Time.
 */
async function answerWizardInput(
  client: TorrowClient,
  created: CreatedDemoService,
  plan: DemoBookingPlan,
  session: BookingWizardSession,
  step: BookingInputRequiredStep,
  options?: BookViaWizardOptions,
): Promise<WizardState & { timePeriod?: { from: Date; to: Date } }> {
  // Сессия — как у хоста без состояния между вызовами (MCP, агент): каждый вызов получает её копию через JSON.
  const stored = throughJson(session);

  // InputRequired + Resource: решение по группе шага — все позиции plan с тем же groupKey (Sale — несколько amount).
  if (step.kind === BookingWizardStepKind.Resource) {
    const { resourceGroupId } = step.detail;

    // «Любой ресурс» — решение хоста: мастер предлагает его флагом anyResourceAllowed, но сам не выбирает.
    const groupKey = [...created.groupIds].find(([, id]) => id === resourceGroupId)?.[0];
    if (groupKey && options?.anyResourceGroupKeys?.includes(groupKey)) {
      if (!step.detail.anyResourceAllowed) {
        throw new Error(`Группа ${groupKey} не допускает «любой ресурс» (anyResourceAllowed: false).`);
      }

      return client.bookings.next(stored, { kind: BookingWizardStepKind.Resource, resourceGroupId, any: true });
    }
    const resources = planResourceChoice(created, plan, resourceGroupId);

    return client.bookings.next(stored, { kind: BookingWizardStepKind.Resource, resourceGroupId, resources });
  }

  // InputRequired + Time: явный интервал / Rent desired window / первый слот listSlots.
  if (step.kind === BookingWizardStepKind.Time) {
    const timePeriod = await resolveWizardTimePeriod(client, created, plan, session, options);

    return {
      ...(await client.bookings.next(stored, {
        kind: BookingWizardStepKind.Time,
        timePeriod: throughJson(timePeriod),
      })),
      timePeriod,
    };
  }

  // InputRequired + Payment: способ оплаты до создания заказа; снимок → session.paymentResource.
  if (step.kind === BookingWizardStepKind.Payment) {
    return client.bookings.next(stored, planPaymentChoice(created, plan));
  }

  // InputRequired + Consumer: participation-поля; profileId уже в start choice.
  if (step.kind === BookingWizardStepKind.Consumer) {
    const consumer = plan.find(
      (c): c is Extract<DemoBookingChoice, { kind: BookingWizardStepKind.Consumer }> =>
        c.kind === BookingWizardStepKind.Consumer,
    );

    // Пустые поля черновика заполняются тестовыми значениями клиента того же типа (имя, email), иначе — текстом.
    const draftFields =
      consumer?.fields ??
      step.detail.draftFields.map((f) => ({
        participationFieldType: f.participationFieldType,
        name: f.name,
        value:
          f.value ??
          EXAMPLE_CLIENT_FIELD_VALUES.find((sample) => sample.participationFieldType === f.participationFieldType)
            ?.value ??
          "SDK example",
      }));

    return client.bookings.next(stored, {
      kind: BookingWizardStepKind.Consumer,
      consumerInformation: { fields: draftFields },
    });
  }

  // Все виды InputRequired разобраны выше: сюда компилятор не пускает.
  const unhandled: never = step;
  throw new Error(`Unhandled step ${JSON.stringify(unhandled)}`);
}

/**
 * Авторизованный client: один plan → заказ через `client.bookings`.
 * Гость / estimate без create — не сюда (см. guest-estimate).
 *
 * Цепочка:
 * 1. start(service, { choice: { kind: BookingWizardStepKind.Consumer, profileId } }) — оркестрация + identity; Blocked → throw.
 * 2. Цикл InputRequired: Resource / Time / Payment / Consumer по plan и текущему step.
 *    Resource choice — решение по группе шага, строки несут снимок item (`BookingResourceChoiceRow`); Payment choice —
 *    снимок способа оплаты; Time — listSlots.
 * 3. ReadyToCreate → bookings.create → снова next в том же цикле.
 * 4. Completed или PaymentRequired — выход (оплату в demo не подтверждаем).
 *
 * Time: options.timePeriod → plan.timePeriod → Rent/AutoRent desired window → listSlots firstSlot.
 *
 * Сессия между вызовами проходит через JSON, как у хоста без состояния (MCP, агент): SDK сам возвращает датам вид
 * `Date`. Возвращаемая сессия — ответ SDK, даты в ней — `Date`.
 */
export async function bookViaWizard(
  client: TorrowClient,
  created: CreatedDemoService,
  plan: DemoBookingPlan,
  options?: BookViaWizardOptions,
): Promise<BookViaWizardResult> {
  let { session, step } = await startWizard(client, created, options?.caller);
  let timePeriod: { from: Date; to: Date } | undefined = options?.timePeriod;
  let caseItem: CaseItem | undefined;

  // Лимит итераций — защита от зацикливания, не от «длинного» мастера.
  for (let i = 0; i < 16; i += 1) {
    if (step.status === BookingWizardStatus.Completed) {
      if (!caseItem) {
        throw new Error("Completed without create");
      }

      return { session, caseItem, timePeriod };
    }
    if (step.status === BookingWizardStatus.Blocked) {
      throw new Error(`wizard Blocked: ${step.detail.reason}`);
    }
    if (step.status === BookingWizardStatus.AuthRequired) {
      throw new Error("AuthRequired unexpected in authorized bookViaWizard");
    }

    // Заказ только через create; post-create next — следующая итерация того же цикла.
    if (step.status === BookingWizardStatus.ReadyToCreate) {
      const createdOrder = await client.bookings.create(throughJson(session));
      caseItem = createdOrder.caseItem;
      ({ session, step } = await client.bookings.next(throughJson(createdOrder.session)));
      continue;
    }

    // PaymentRequired: заказ создан; demo не открывает страницу оплаты и не повторяет next до Paid.
    if (step.status === BookingWizardStatus.PaymentRequired) {
      if (!caseItem) {
        throw new Error("PaymentRequired without create");
      }
      console.log(JSON.stringify({ afterCreateStatus: step.status }));

      return { session, caseItem, timePeriod };
    }
    const answered = await answerWizardInput(client, created, plan, session, step, options);
    ({ session, step } = answered);
    timePeriod = answered.timePeriod ?? timePeriod;
  }
  throw new Error("Wizard loop exceeded");
}

/**
 * Проходит мастер записи по plan до `ReadyToCreate` и возвращает session **без** `bookings.create` —
 * entrypoint сам вызывает create и проверяет исход (например, отказ платёжного провайдера).
 * Шаги и выбор времени — как у {@link bookViaWizard}.
 */
export async function advanceViaWizardToCreate(
  client: TorrowClient,
  created: CreatedDemoService,
  plan: DemoBookingPlan,
  options?: BookViaWizardOptions,
): Promise<{ session: BookingWizardSession; timePeriod?: { from: Date; to: Date } }> {
  let { session, step } = await startWizard(client, created, options?.caller);
  let timePeriod: { from: Date; to: Date } | undefined = options?.timePeriod;

  // Лимит итераций — защита от зацикливания, не от «длинного» мастера.
  for (let i = 0; i < 16; i += 1) {
    if (step.status === BookingWizardStatus.ReadyToCreate) {
      return { session, timePeriod };
    }
    if (step.status !== BookingWizardStatus.InputRequired) {
      throw new Error(`Unexpected step before create ${step.status}`);
    }
    const answered = await answerWizardInput(client, created, plan, session, step, options);
    ({ session, step } = answered);
    timePeriod = answered.timePeriod ?? timePeriod;
  }
  throw new Error("Wizard loop exceeded");
}
