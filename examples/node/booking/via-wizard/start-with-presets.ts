/**
 * Старт мастера записи с заданными данными: мастер и поля клиента, которые хост знает до записи.
 * Так делает сайт, где клиент уже выбрал мастера на его странице и вошёл в свой аккаунт сайта: хост передаёт мастера в
 * `bookings.start({ resourceGroups })`, а имя и email — в `bookings.start({ consumerFields })`. Мастер записи не
 * спрашивает то, что уже задано: шага выбора мастера нет (группа закреплена), шаг Consumer пропускается (все поля
 * заполнены), остаётся только время.
 * Пример создаёт свои услугу и мастеров, проверяет заказ и удаляет созданное.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/start-with-presets.ts
 * @exampleMutates true
 */
import {
  BookingSlotsLayoutKind,
  BookingWizardStatus,
  BookingWizardStepKind,
  CaseParticipantType,
  InformationFieldRequirementType,
  InformationFieldType,
  PublicityType,
  ServiceType,
  TorrowClient,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  UsageType,
  type AmountProperties,
  type BookingResourceGroupChoice,
  type InformationFieldRequirements,
  type InformationFieldValue,
  type ResourceItemForCreateOrUpdate,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { ResourceBuilder, ServiceBuilder } from "@torrow/sdk-client/builders";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

/** Длительность записи — 1 час. */
const HOUR_SECONDS = 3600;

/** Поля клиента услуги: имя и email, оба обязательны и видны пользователю. */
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

/**
 * Данные клиента, которые хост уже знает (например, из аккаунта на своём сайте). Тип и подпись — как у требования
 * услуги: по ним мастер записи сопоставляет значение с полем. Домен example.com почту не доставляет.
 */
const knownClientFields: InformationFieldValue[] = [
  { participationFieldType: InformationFieldType.FullName, name: "ФИО", value: "Гость примера SDK" },
  { participationFieldType: InformationFieldType.MainEmail, name: "Email", value: "sdk-example@example.com" },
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

/** Мастера Анна и Иван (в этом порядке). */
const masterDrafts: readonly ResourceItemForCreateOrUpdate[] = [
  { name: "Анна", usageType: UsageType.Rent, amountProperties: oneMaster },
  { name: "Иван", usageType: UsageType.Rent, amountProperties: oneMaster },
];

async function main(): Promise<void> {
  // Вход владельца услуги: вспомогательная функция примеров берёт учётную запись из .env, при первом запуске спрашивает
  // код из письма и сохраняет токены в файл. В приложении на её месте — TorrowAuth.connect / loginWithOtp.
  const { client: owner } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/start-with-presets" });
  const profileId = (await owner.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один профиль пользователя.");
  }

  let serviceId: string | undefined;
  const resourceIds: string[] = [];
  let caseId: string | undefined;
  try {
    // 1. Услуга записи на 1 час, рабочий день завтра 09–18 UTC. Шаги: «Мастер» → время.
    const runId = String(Date.now());
    const workBegin = new Date();
    workBegin.setUTCDate(workBegin.getUTCDate() + 1);
    workBegin.setUTCHours(9, 0, 0, 0);
    const workEnd = new Date(workBegin);
    workEnd.setUTCHours(18, 0, 0, 0);
    const serviceDraft: ServiceItemForCreateOrUpdate = {
      name: `SDK старт с заданными данными (${runId})`,
      schedule: { scheduleRanges: [{ name: "Рабочий день", beginning: workBegin, ending: workEnd }] },
      participateFieldRequirements: clientFields,
    };
    const built = ServiceBuilder.create(serviceDraft)
      .withType(ServiceType.RegisterOnTime, { defaultDuration: HOUR_SECONDS })
      .addResourceStep({ key: "master", groupName: "Мастер", usageType: UsageType.Rent })
      .addTimeStep()
      .build();
    const service = await owner.services.create(built.body, { profileId });
    serviceId = service.id ?? undefined;
    if (!serviceId) {
      throw new Error("Созданная услуга не содержит id.");
    }
    const masterGroupId = built.resourceGroupIds.master;

    // 2. Мастера Анна и Иван, сразу связанные с группой «Мастер». Гостю запись доступна только на публичной услуге с
    //    публичными ресурсами.
    for (const draft of masterDrafts) {
      const body = ResourceBuilder.create({ ...draft, name: `${draft.name} (${runId})` })
        .attachToService(service, masterGroupId)
        .build().body;
      const resource = await owner.resources.create(body, { profileId, parentId: serviceId });
      if (!resource.id) {
        throw new Error(`Созданный ресурс ${draft.name} не содержит id.`);
      }
      resourceIds.push(resource.id);
      await owner.resources.updatePublicity(resource.id, PublicityType.PublicAvailable);
    }
    await owner.services.updatePublicity(serviceId, PublicityType.PublicAvailable);
    const [annaId, ivanId] = resourceIds as [string, string];
    console.log(JSON.stringify({ serviceId, masterGroupId, annaId, ivanId }));

    // 3. Гость стартует запись с тем, что хост уже знает: мастер Иван (ресурс группы «Мастер») и поля клиента.
    //    Гость читает услугу сам: копия владельца несёт его роль, и мастер записи повёл бы запись как администратор
    //    услуги.
    const guest = new TorrowClient({});
    const guestService = await guest.services.get(serviceId);
    const knownMaster: BookingResourceGroupChoice = {
      resourceGroupId: masterGroupId,
      resources: [{ resourceId: ivanId }],
    };
    const started = await guest.bookings.start(
      { service: guestService },
      { resourceGroups: [knownMaster], consumerFields: knownClientFields },
    );

    // Группа «Мастер» заполнена и закреплена — первый шаг сразу время, а не выбор мастера.
    if (started.step.status !== BookingWizardStatus.InputRequired || started.step.kind !== BookingWizardStepKind.Time) {
      throw new Error(`Ожидался шаг Time, пришёл ${started.step.status}`);
    }
    if (!started.session.selection.presetResourceGroupIds?.includes(masterGroupId)) {
      throw new Error("Группа «Мастер» не закреплена.");
    }
    console.log("start с мастером и полями клиента: первый шаг — время — OK");

    // 4. Закреплённую группу нельзя поменять ответом на шаг: мастер записи отказывает до запроса (InvalidInput),
    //    сессия не меняется. Хосту, который хочет оставить выбор мастера пользователю, не нужен `resourceGroups` — он
    //    отвечает на шаг «Мастер» обычным `next`.
    try {
      await guest.bookings.next(started.session, {
        kind: BookingWizardStepKind.Resource,
        resourceGroupId: masterGroupId,
        resources: [{ resourceId: annaId }],
      });
      throw new Error("Ответ на закреплённую группу: ожидался отказ InvalidInput.");
    } catch (error) {
      if (!(error instanceof TorrowSdkError) || error.category !== TorrowSdkErrorCategory.InvalidInput) {
        throw error;
      }
      console.log("ответ на закреплённую группу «Мастер» — InvalidInput — OK");
    }

    // 5. Время — первый свободный слот рабочего дня у Ивана. Все поля клиента заданы при старте, поэтому шаг Consumer
    //    пропускается: мастер записи сразу готов к созданию заказа. Если бы поле было пустым, шаг Consumer пришёл бы с
    //    заданными значениями в черновике (источник Preset), и гость заполнил бы только недостающее.
    const layout = await guest.bookings.listSlots(started.session, {
      layout: BookingSlotsLayoutKind.Flat,
      searchPeriod: { from: workBegin, to: workEnd },
    });
    const slot = layout.layout === BookingSlotsLayoutKind.Flat ? layout.slots[0] : undefined;
    if (!slot) {
      throw new Error("Нет свободного слота в рабочем дне услуги.");
    }
    const ready = await guest.bookings.next(started.session, { kind: BookingWizardStepKind.Time, timePeriod: slot });
    if (ready.step.status !== BookingWizardStatus.ReadyToCreate) {
      throw new Error(`Ожидался ReadyToCreate, пришёл ${ready.step.status}`);
    }
    console.log("время выбрано, шаг Consumer пропущен — ReadyToCreate — OK");

    // 6. Создание заказа.
    const created = await guest.bookings.create(ready.session);
    caseId = created.session.caseId ?? undefined;
    if (!caseId) {
      throw new Error("Созданный заказ не содержит id.");
    }

    // 7. Заказ глазами владельца: мастер — Иван, у клиента имя и email из заданных при старте полей.
    const order = await owner.cases.get(caseId);
    const participants = await owner.cases.listCaseParticipants(caseId);
    const consumerFields =
      participants.find((entry) => entry.caseParticipation?.caseParticipantType === CaseParticipantType.Consumer)
        ?.caseParticipation?.contactInformation?.fields ?? [];
    const valueOf = (name: string): string | null | undefined =>
      consumerFields.find((field) => field.name === name)?.value;
    if (!(order.bookingResourceList ?? []).some((row) => row.id === ivanId)) {
      throw new Error(`Заказ ${caseId}: мастер не Иван.`);
    }
    for (const field of knownClientFields) {
      if (valueOf(field.name ?? "") !== field.value) {
        throw new Error(`Заказ ${caseId}: поле «${field.name}» не из заданных при старте.`);
      }
    }
    console.log(`владелец: заказ ${caseId} — мастер Иван, имя и email клиента из start — OK`);

    console.log("bookings start-with-presets — OK");
  } finally {
    // Очистка и при ошибке сценария: заказ (отмена и удаление владельцем услуги), мастера, услуга. Ошибка очистки
    // выводится, но не скрывает первичную ошибку сценария.
    if (caseId) {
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
  console.error("bookings start-with-presets — FAILED");
  console.error(error);
  process.exit(1);
});
