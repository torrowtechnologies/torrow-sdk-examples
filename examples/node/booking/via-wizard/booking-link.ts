/**
 * Ссылка на запись: ресурсы групп и поля клиента, которые хост знает не от пользователя, а из ссылки.
 * Так работает виджет записи на сайте: владелец услуги даёт ссылку, которая заранее выбирает филиал (скрытую группу —
 * пользователь её не выбирает) и передаёт код партнёра (скрытое поле клиента — у пользователя его не спрашивают).
 * Разбор ссылки — у хоста, SDK принимает уже разобранные значения.
 * 1. Сразу: данные ссылки — в `bookings.start({ resourceGroups, consumerFields })`, гость проходит запись до `create`.
 * 2. На шаге и в конце: запись без данных ссылки при старте — на `Blocked` / `InvalidHiddenStep` хост отвечает
 *    ресурсом скрытой группы, у гостя спрашивает только поля без `isHidden`, а скрытое поле подставляет перед `create`
 *    ответом на шаг Consumer.
 * 3. Ссылка без поля: `create` отказывает до HTTP — `ConsumerDataInsufficient` с `problems[]`.
 * Пример создаёт свои услугу и ресурсы, проверяет заказы и удаляет созданное.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/booking-link.ts
 * @exampleMutates true
 */
import {
  BookingSlotsLayoutKind,
  BookingWizardBlockedReason,
  BookingWizardErrorReason,
  BookingWizardStatus,
  BookingWizardStepKind,
  CaseParticipantType,
  InformationFieldRequirementType,
  InformationFieldType,
  PublicityType,
  ServiceType,
  TorrowClient,
  TorrowSdkError,
  UsageType,
  type BookingConsumerDataProblem,
  type BookingResourceGroupChoice,
  type BookingTimePeriod,
  type BookingWizardResult,
  type BookingWizardSession,
  type InformationFieldRequirements,
  type InformationFieldValue,
  type ResourceItemForCreateOrUpdate,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { ResourceBuilder, ServiceBuilder } from "@torrow/sdk-client/builders";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

/** Длительность записи — 1 час. */
const HOUR_SECONDS = 3600;

/** Адрес страницы виджета на сайте владельца услуги (пример; ссылку разбирает только этот скрипт). */
const WIDGET_PAGE_URL = "https://widget.example.com/booking";

/** Подпись скрытого поля: `*` в начале делает поле скрытым от пользователя. В ссылке — подпись без `*`. */
const PARTNER_CODE_FIELD_NAME = "*Код партнёра";

/** Значение скрытого поля, которое передаёт ссылка. */
const PARTNER_CODE = "P-42";

/**
 * Поля клиента услуги: имя и email видны пользователю, код партнёра скрыт и обязателен — заказ без него не создаётся.
 * Тип скрытого поля — `CustomString`: свободная строка анкеты.
 */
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
    {
      participationFieldType: InformationFieldType.CustomString,
      participationFieldRequirementType: InformationFieldRequirementType.Required,
      name: PARTNER_CODE_FIELD_NAME,
    },
  ],
};

/** Что вводит гость в форме записи — только видимые поля (домен example.com почту не доставляет). */
const guestInput: Readonly<Record<string, string>> = {
  ФИО: "Гость примера SDK",
  Email: "sdk-example@example.com",
};

/** Мастер: один человек, одна запись за раз. */
const annaDraft: ResourceItemForCreateOrUpdate = {
  name: "Анна",
  usageType: UsageType.Rent,
  amountProperties: { measure: 0, totalAmount: 1, firstValue: 1, plusStep: 1, minusStep: 1, digitsInMeasure: 0 },
};

/**
 * Филиалы — характеристика заказа (`Specification`) без длительности: длительность записи остаётся длительностью
 * услуги. Группа филиала скрыта, поэтому филиал задаёт только ссылка.
 */
const branchDrafts: readonly ResourceItemForCreateOrUpdate[] = [
  { name: "Филиал на Ленина", usageType: UsageType.Specification },
  { name: "Филиал на Мира", usageType: UsageType.Specification },
];

/**
 * Шаги, одинаковые для всех записей примера: мастер Анна → первый свободный слот рабочего дня. Возвращает следующий
 * шаг — у этой услуги это шаг Consumer.
 */
async function chooseAnnaAndSlot(
  guest: TorrowClient,
  session: BookingWizardSession,
  masterGroupId: string,
  annaId: string,
  window: BookingTimePeriod,
): Promise<BookingWizardResult> {
  const withAnna = await guest.bookings.next(session, {
    kind: BookingWizardStepKind.Resource,
    resourceGroupId: masterGroupId,
    resources: [{ resourceId: annaId }],
  });
  const layout = await guest.bookings.listSlots(withAnna.session, {
    layout: BookingSlotsLayoutKind.Flat,
    searchPeriod: window,
  });
  const slot = layout.layout === BookingSlotsLayoutKind.Flat ? layout.slots[0] : undefined;
  if (!slot) {
    throw new Error("Нет свободного слота в рабочем дне услуги.");
  }

  return guest.bookings.next(withAnna.session, { kind: BookingWizardStepKind.Time, timePeriod: slot });
}

/**
 * Форма гостя на шаге Consumer: только строки черновика без `isHidden`, значения — из ввода гостя. Тип и подпись
 * берутся из строки черновика: так мастер точно сопоставит значение с требованием.
 */
function guestForm(result: BookingWizardResult): InformationFieldValue[] {
  const { step } = result;
  if (step.status !== BookingWizardStatus.InputRequired || step.kind !== BookingWizardStepKind.Consumer) {
    throw new Error(`Ожидался шаг Consumer, пришёл ${step.status}`);
  }

  return step.detail.draftFields
    .filter((field) => !field.isHidden)
    .map((field) => ({
      participationFieldType: field.participationFieldType,
      name: field.name,
      value: guestInput[field.name ?? ""] ?? null,
    }));
}

async function main(): Promise<void> {
  const { client: owner } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/booking-link" });
  const profileId = (await owner.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один профиль пользователя.");
  }

  let serviceId: string | undefined;
  const resourceIds: string[] = [];
  const caseIds: string[] = [];
  try {
    // 1. Услуга записи на 1 час, рабочий день завтра 09–18 UTC. Шаги: «Мастер» → скрытый «Филиал» → время. Шаг
    //    филиала скрыт и без автовыбора, группа обязательна: без ресурса из ссылки запись невозможна (Blocked).
    const runId = String(Date.now());
    const workBegin = new Date();
    workBegin.setUTCDate(workBegin.getUTCDate() + 1);
    workBegin.setUTCHours(9, 0, 0, 0);
    const workEnd = new Date(workBegin);
    workEnd.setUTCHours(18, 0, 0, 0);
    const serviceDraft: ServiceItemForCreateOrUpdate = {
      name: `SDK ссылка на запись (${runId})`,
      schedule: { scheduleRanges: [{ name: "Рабочий день", beginning: workBegin, ending: workEnd }] },
      participateFieldRequirements: clientFields,
    };
    const built = ServiceBuilder.create(serviceDraft)
      .withType(ServiceType.RegisterOnTime, { defaultDuration: HOUR_SECONDS })
      .addResourceStep({ key: "master", groupName: "Мастер", usageType: UsageType.Rent })
      .addResourceStep({
        key: "branch",
        groupName: "Филиал",
        usageType: UsageType.Specification,
        minResources: 1,
        maxResources: 1,
        hiddenStep: true,
        autoChoiceResource: false,
      })
      .addTimeStep()
      .build();
    const service = await owner.services.create(built.body, { profileId });
    serviceId = service.id ?? undefined;
    if (!serviceId) {
      throw new Error("Созданная услуга не содержит id.");
    }
    const masterGroupId = built.resourceGroupIds.master;
    const branchGroupId = built.resourceGroupIds.branch;

    // 2. Мастер и филиалы, сразу связанные со своими группами услуги. Гостю запись доступна только на публичной
    //    услуге с публичными ресурсами.
    const resourcePlan = [
      { draft: annaDraft, groupId: masterGroupId },
      ...branchDrafts.map((draft) => ({ draft, groupId: branchGroupId })),
    ];
    for (const { draft, groupId } of resourcePlan) {
      const body = ResourceBuilder.create({ ...draft, name: `${draft.name} (${runId})` })
        .attachToService(service, groupId)
        .build().body;
      const resource = await owner.resources.create(body, { profileId, parentId: serviceId });
      if (!resource.id) {
        throw new Error(`Созданный ресурс ${draft.name} не содержит id.`);
      }
      resourceIds.push(resource.id);
      await owner.resources.updatePublicity(resource.id, PublicityType.PublicAvailable);
    }
    await owner.services.updatePublicity(serviceId, PublicityType.PublicAvailable);
    const annaId = resourceIds[0]!;
    const linkBranchId = resourceIds[2]!;
    console.log(JSON.stringify({ serviceId, masterGroupId, branchGroupId, linkBranchId }));

    // 3. Ссылка на запись, которую владелец разместил на сайте: филиал «на Мира» и код партнёра. Хост виджета
    //    разбирает её стандартным URL: `createOrderResourceParams=<группа>_<ресурс>_<количество>`,
    //    `prefilledFields=<подпись>_<значение>` (подпись — до первого `_`, без `*`). В этой ссылке — по одному значению.
    const link = new URL(
      `${WIDGET_PAGE_URL}?serviceId=${serviceId}` +
        `&createOrderResourceParams=${branchGroupId}_${linkBranchId}_1` +
        `&prefilledFields=${encodeURIComponent(`Код партнёра_${PARTNER_CODE}`)}`,
    );
    const [linkGroupId, linkResourceId, linkAmount] = (link.searchParams.get("createOrderResourceParams") ?? "").split(
      "_",
    );
    const linkGroups: BookingResourceGroupChoice[] = [
      { resourceGroupId: linkGroupId!, resources: [{ resourceId: linkResourceId!, amount: Number(linkAmount) }] },
    ];
    const prefilled = link.searchParams.get("prefilledFields") ?? "";
    const linkFieldLabel = prefilled.slice(0, prefilled.indexOf("_")).toLowerCase();
    const linkFieldValue = prefilled.slice(prefilled.indexOf("_") + 1);

    // Гость читает услугу сам: копия владельца несёт его роль (personalInfo), и мастер повёл бы запись как
    // администратор услуги. Поле ссылки сопоставляется с требованием услуги по подписи без `*` и без учёта регистра,
    // как читает ссылку приложение Torrow, — мастеру нужны точные тип и подпись требования.
    const guest = new TorrowClient({});
    const guestService = await guest.services.get(serviceId);
    const window: BookingTimePeriod = { from: workBegin, to: workEnd };
    const linkConsumerFields: InformationFieldValue[] = (
      guestService.participateFieldRequirements?.participateFieldRequirementList ?? []
    )
      .filter((requirement) => (requirement.name ?? "").replace(/^\*/, "").toLowerCase() === linkFieldLabel)
      .map((requirement) => ({
        participationFieldType: requirement.participationFieldType,
        name: requirement.name,
        value: linkFieldValue,
      }));

    // 4. Запись 1 — данные ссылки сразу при старте. Заданный филиал закреплён: мастер не блокирует запись и не
    //    спрашивает скрытую группу. На шаге Consumer скрытое поле уже заполнено из ссылки (источник Preset), гость
    //    заполняет только видимые строки.
    const first = await guest.bookings.start(
      { service: guestService },
      { resourceGroups: linkGroups, consumerFields: linkConsumerFields },
    );
    const firstConsumer = await chooseAnnaAndSlot(guest, first.session, masterGroupId, annaId, window);
    const firstReady = await guest.bookings.next(firstConsumer.session, {
      kind: BookingWizardStepKind.Consumer,
      consumerInformation: { fields: guestForm(firstConsumer) },
    });
    const firstCreated = await guest.bookings.create(firstReady.session);
    caseIds.push(firstCreated.session.caseId!);
    console.log(`запись 1 (данные ссылки при старте): заказ ${firstCreated.session.caseId} — OK`);

    // 5. Запись 2 — данные ссылки на шагах. Старт без ссылки: обязательный скрытый филиал без ресурса — Blocked, и
    //    деталь называет группу. Хост, у которого есть ресурс этой группы из ссылки, отвечает им на шаг Resource.
    const blocked = await guest.bookings.start({ service: guestService });
    if (
      blocked.step.status !== BookingWizardStatus.Blocked ||
      blocked.step.detail.reason !== BookingWizardBlockedReason.InvalidHiddenStep
    ) {
      throw new Error(`Ожидался Blocked / InvalidHiddenStep, пришёл ${blocked.step.status}`);
    }
    const blockedGroupId = blocked.step.detail.resourceGroupId;
    const fromLink = linkGroups.find((group) => group.resourceGroupId === blockedGroupId);
    if (!fromLink) {
      throw new Error("В ссылке нет ресурса заблокированной группы.");
    }
    const unblocked = await guest.bookings.next(blocked.session, { kind: BookingWizardStepKind.Resource, ...fromLink });
    const secondConsumer = await chooseAnnaAndSlot(guest, unblocked.session, masterGroupId, annaId, window);

    // Гость заполняет только видимые строки: пустое скрытое поле шаг не держит, мастер сразу готов к созданию. Перед
    // create хост передаёт значение скрытого поля из ссылки ответом на шаг Consumer — тем же полем, что при старте.
    const secondFilled = await guest.bookings.next(secondConsumer.session, {
      kind: BookingWizardStepKind.Consumer,
      consumerInformation: { fields: guestForm(secondConsumer) },
    });
    const secondReady = await guest.bookings.next(secondFilled.session, {
      kind: BookingWizardStepKind.Consumer,
      consumerInformation: { fields: linkConsumerFields },
    });
    const secondCreated = await guest.bookings.create(secondReady.session);
    caseIds.push(secondCreated.session.caseId!);
    console.log(`запись 2 (ресурс ответом на Blocked, поле перед create): заказ ${secondCreated.session.caseId} — OK`);

    // 6. Заказы глазами владельца: филиал из ссылки — в ресурсах заказа, код партнёра — в полях клиента.
    for (const caseId of caseIds) {
      const order = await owner.cases.get(caseId);
      const participants = await owner.cases.listCaseParticipants(caseId);
      const consumer = participants.find(
        (entry) => entry.caseParticipation?.caseParticipantType === CaseParticipantType.Consumer,
      );
      const partnerCode = consumer?.caseParticipation?.contactInformation?.fields?.find(
        (field) => field.name === PARTNER_CODE_FIELD_NAME,
      )?.value;
      if (!(order.bookingResourceList ?? []).some((row) => row.id === linkBranchId) || partnerCode !== PARTNER_CODE) {
        throw new Error(`Заказ ${caseId}: нет филиала или кода партнёра из ссылки.`);
      }
    }
    console.log("владелец: в обоих заказах филиал и код партнёра из ссылки — OK");

    // 7. Ссылка без поля: филиал есть, кода партнёра нет — хост задаёт при старте только группу. Мастер доходит до
    //    ReadyToCreate (скрытое поле шаг не держит), а create отказывает до HTTP: данных для заказа недостаточно.
    //    problems[] называет тип и подпись каждого поля — хост подставил бы значения ответом Consumer или сообщил, что
    //    ссылка неполная. Заказ не создаётся.
    const third = await guest.bookings.start({ service: guestService }, { resourceGroups: linkGroups });
    const thirdConsumer = await chooseAnnaAndSlot(guest, third.session, masterGroupId, annaId, window);
    const thirdReady = await guest.bookings.next(thirdConsumer.session, {
      kind: BookingWizardStepKind.Consumer,
      consumerInformation: { fields: guestForm(thirdConsumer) },
    });
    try {
      const unexpected = await guest.bookings.create(thirdReady.session);
      caseIds.push(unexpected.session.caseId!);
      throw new Error("Ссылка без поля: ожидался отказ ConsumerDataInsufficient.");
    } catch (error) {
      if (
        !(error instanceof TorrowSdkError) ||
        error.detail?.reason !== BookingWizardErrorReason.ConsumerDataInsufficient
      ) {
        throw error;
      }

      // Строки problems[] этого отказа — BookingConsumerDataProblem: тип и подпись поля для ответа на шаг Consumer.
      const missing = (error.problems ?? []) as readonly BookingConsumerDataProblem[];
      console.log(
        "ссылка без поля: create — ConsumerDataInsufficient:",
        JSON.stringify(missing.map(({ participationFieldType, name }) => ({ participationFieldType, name }))),
      );
    }

    console.log("bookings booking-link — OK");
  } finally {
    // Очистка и при ошибке сценария: заказы (отмена и удаление владельцем услуги), ресурсы, услуга. Ошибка очистки
    // выводится, но не скрывает первичную ошибку сценария.
    for (const caseId of [...caseIds].reverse()) {
      try {
        await owner.cases.cancelCase(caseId, { userMessage: "Очистка временного SDK-примера" });
      } catch (error) {
        console.error(`cleanup cancel case ${caseId}:`, error);
      }
      try {
        await owner.cases.delete(caseId);
      } catch (error) {
        console.error(`cleanup case ${caseId}:`, error);
      }
    }
    for (const resourceId of [...resourceIds].reverse()) {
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
  console.error("bookings booking-link — FAILED");
  console.error(error);
  process.exit(1);
});
