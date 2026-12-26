/**
 * Отказ в отмене записи по сроку: гость записался на завтра, а срок отмены уже прошёл.
 * Владелец задаёт срок отмены двумя способами: настройкой услуги «запрет отмены за N минут до начала»
 * (`disableCancelMyParticipationBeforeMinutes`, тег `<N>:DisableCancelMyParticipation`) и окном закрытия заказа
 * (`registrationClose`, секунды до начала). Мастер записи показывает, можно ли отменить запись и до какого
 * момента (`detail.cancelScope` и `detail.cancelDeadline` шагов после создания); то же без сессии мастера, по ссылке
 * гостя, — `bookings.getOrder`. Срок проверяет сервер: после срока он отказывает в отмене, ничего не меняя — ни заказ,
 * ни участие гостя, а `bookings.cancel` отдаёт его отказ причиной `CancelNotAllowed` с ответом сервера в
 * `serverError`; момент срока в отказе по тегу совпадает со сроком SDK. Хосту достаточно этой причины: тот же отказ
 * мастер даёт и до запроса — заказу, который уже отменён или завершён. Владелец заказа (полное право) отменяет его без сроков.
 * Пример создаёт свои услугу и мастера, проверяет заказ и удаляет созданное.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/cancel-deadline.ts
 * @exampleMutates true
 */
import {
  ApiErrorName,
  BookingCancelEffectStep,
  BookingSlotsLayoutKind,
  BookingWizardErrorReason,
  BookingWizardStatus,
  BookingWizardStepKind,
  buildOrderOpenUrl,
  CaseState,
  InformationFieldRequirementType,
  InformationFieldType,
  OrderCancelScope,
  PublicityType,
  ServiceType,
  TorrowClient,
  TorrowSdkEffectState,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  TorrowSdkRequestState,
  UsageType,
  type AmountProperties,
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

/**
 * Срок отмены — за двое суток до начала. Запись примера — завтра, меньше чем через двое суток, поэтому срок уже
 * прошёл в момент записи. Сама запись при этом открыта: срок отмены ограничивает только отмену.
 */
const CANCEL_BEFORE_MINUTES = 2 * 24 * 60;

/** То же окно в секундах — для окна закрытия заказа (`registrationClose`). */
const CANCEL_BEFORE_SECONDS = CANCEL_BEFORE_MINUTES * 60;

/** То же окно в миллисекундах — для расчёта ожидаемого срока по началу записи. */
const CANCEL_BEFORE_MS = CANCEL_BEFORE_SECONDS * 1000;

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
    value: "Гость примера SDK",
  },
  {
    participationFieldType: InformationFieldType.MainEmail,
    name: "Email",
    value: "sdk-example@example.com",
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
 * Заказ и участие гостя глазами владельца услуги одной строкой — чтобы сравнить до и после отказа в отмене: состояние
 * заказа (`cases.get`) и состояние строки гостя (по id его участника из сессии) в списке участников заказа
 * (`cases.listCaseParticipants`; участия нет — `undefined`).
 */
async function bookingState(owner: TorrowClient, caseId: string, participantId: string): Promise<string> {
  const order = await owner.cases.get(caseId);
  const participants = await owner.cases.listCaseParticipants(caseId);
  const guestEntry = participants.find((entry) => entry.caseParticipation?.id === participantId);

  return `заказ ${order.caseState}, участие гостя ${guestEntry?.caseParticipation?.caseParticipantState}`;
}

/**
 * Гость пытается отменить запись после срока: сервер отказывает, ничего не меняя, а мастер записи отдаёт его отказ
 * причиной `CancelNotAllowed` — запрос отправлен (`request: Started`), отмена не применена (effect
 * `BookingCancelEffectStep.CancelOrder: NotApplied` — гость единственный клиент и отменяет заказ целиком), ответ
 * сервера — в `serverError`.
 * Имя ошибки сервера говорит, какой срок прошёл:
 * `CASE_CANCELLATION_DEADLINE_PASSED` — настройка услуги (тег), `CASE_REGISTRATION_HAS_ALREADY_FINISHED` — окно
 * закрытия заказа. Возвращает отказ: пример сверяет момент срока в нём. Другую ошибку пример не ожидает и пробрасывает.
 */
async function expectCancelRefused(
  guest: TorrowClient,
  session: BookingWizardSession,
  serverErrorName: ApiErrorName,
): Promise<TorrowSdkError> {
  try {
    await guest.bookings.cancel(session);
  } catch (error) {
    const refused =
      error instanceof TorrowSdkError &&
      error.category === TorrowSdkErrorCategory.InvalidState &&
      error.detail?.reason === BookingWizardErrorReason.CancelNotAllowed &&
      error.request === TorrowSdkRequestState.Started &&
      error.serverError?.name === serverErrorName &&
      error.getEffectState(BookingCancelEffectStep.CancelOrder) === TorrowSdkEffectState.NotApplied;
    if (!refused) {
      throw error;
    }

    return error;
  }
  throw new Error("Отмена после срока: ожидался отказ CancelNotAllowed.");
}

async function main(): Promise<void> {
  const { client: owner } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/cancel-deadline" });
  const profileId = (await owner.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один профиль пользователя.");
  }

  let serviceId: string | undefined;
  let resourceId: string | undefined;
  let caseId: string | undefined;
  let caseCanceled = false;
  try {
    // 1. Услуга записи на 1 час со сроком отмены за двое суток, рабочий день завтра 09–18 UTC, шаги «Мастер» → время.
    const runId = String(Date.now());
    const workBegin = new Date();
    workBegin.setUTCDate(workBegin.getUTCDate() + 1);
    workBegin.setUTCHours(9, 0, 0, 0);
    const workEnd = new Date(workBegin);
    workEnd.setUTCHours(18, 0, 0, 0);
    const serviceDraft: ServiceItemForCreateOrUpdate = {
      name: `SDK срок отмены (${runId})`,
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

      // Срок отмены — настройка поведения услуги. SDK запишет её тегом `2880:DisableCancelMyParticipation` сразу
      // после создания услуги второй записью тегов (`PUT .../tags`) с проверкой версии созданной услуги.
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
    const service = await owner.services.create(built.body, { profileId });
    serviceId = service.id ?? undefined;
    if (!serviceId) {
      throw new Error("Созданная услуга не содержит id.");
    }

    // Созданная услуга несёт записанные настройки; отдельное чтение подтверждает, что сервер их сохранил.
    const deadline = await owner.services.getBehaviorSettings(serviceId);
    if (
      service.behaviorSettings?.disableCancelMyParticipationBeforeMinutes !== CANCEL_BEFORE_MINUTES ||
      deadline.settings.disableCancelMyParticipationBeforeMinutes !== CANCEL_BEFORE_MINUTES
    ) {
      throw new Error("Срок отмены не записан в настройки услуги.");
    }
    const masterGroupId = built.resourceGroupIds.master;

    // 2. Мастер Анна, сразу в группе «Мастер». Гостю запись доступна только на публичной услуге с публичными
    //    ресурсами.
    const masterBody = ResourceBuilder.create({
      ...masterDraft,
      name: `${masterDraft.name} (${runId})`,
    })
      .attachToService(service, masterGroupId)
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

    // 3. Гость записывается на завтра: мастер → первый свободный слот → имя и email → заказ. Гость читает услугу сам:
    //    копия владельца несёт его роль, и мастер записи повёл бы запись как администратор услуги.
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
    const slot = layout.layout === BookingSlotsLayoutKind.Flat ? layout.slots[0] : undefined;
    if (!slot) {
      throw new Error("Нет свободного слота в рабочем дне услуги.");
    }
    const withTime = await guest.bookings.next(withMaster.session, {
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

    // Сессия после создания несёт токен гостя и id его участника: по ним мастер читает заказ от имени гостя.
    const { session } = await guest.bookings.create(ready.session);
    caseId = session.caseId ?? undefined;
    if (!caseId) {
      throw new Error("Созданный заказ не содержит id.");
    }
    const participantId = session.consumerCaseParticipantId;
    if (!participantId) {
      throw new Error("Сессия после создания не содержит id участника гостя.");
    }
    const booked = await bookingState(owner, caseId, participantId);
    if (booked.endsWith("undefined")) {
      throw new Error("Владелец не видит участия гостя в заказе.");
    }

    // Сессия гостя без снимка услуги: `bookings.getOrder` по ней читает услугу заново — с настройками, которые владелец
    // меняет по ходу примера. Заказ читается от имени гостя (его токен и id участника — в сессии).
    const guestOrder: BookingWizardSession = {
      ...session,
      service: undefined,
    };
    console.log(`гость записался на ${slot.from.toISOString()}: срок отмены (за 2 суток) уже прошёл — запись открыта`);

    // 4. Срок по настройке услуги: мастер записи заранее сообщает, что отмена записи недоступна, и называет
    //    срок — за двое суток до начала записи (он уже прошёл). Отмену отказывает сервер; в его отказе по тегу —
    //    тот же момент (`serverError.parameters.date_time`, ISO в UTC), поэтому подпись хоста «Отменить можно до …»
    //    не расходится с сервером. Заказ и участие гостя не изменились.
    const tagDeadline = new Date(slot.from.getTime() - CANCEL_BEFORE_MS);
    const { step } = await guest.bookings.next(guestOrder);
    if (step.status !== BookingWizardStatus.Completed && step.status !== BookingWizardStatus.PaymentRequired) {
      throw new Error(`После создания заказа ожидался Completed или PaymentRequired, пришёл ${step.status}`);
    }
    if (
      step.detail.cancelScope !== OrderCancelScope.NotAllowed ||
      step.detail.cancelDeadline?.getTime() !== tagDeadline.getTime()
    ) {
      throw new Error(`Настройка срока отмены: ожидались cancelScope: notAllowed и срок ${tagDeadline.toISOString()}.`);
    }
    const tagRefusal = await expectCancelRefused(guest, session, ApiErrorName.CaseCancellationDeadlinePassed);
    const serverDeadline = tagRefusal.serverError?.parameters?.date_time;
    if (!serverDeadline || new Date(serverDeadline).getTime() !== tagDeadline.getTime()) {
      throw new Error(`Срок в отказе сервера ${serverDeadline}, срок SDK ${tagDeadline.toISOString()}.`);
    }
    if ((await bookingState(owner, caseId, participantId)) !== booked) {
      throw new Error("Отказ в отмене по настройке услуги изменил запись.");
    }
    console.log(
      `настройка услуги: cancelScope: notAllowed, cancelDeadline ${tagDeadline.toISOString()} = момент в отказе ` +
        "сервера (CASE_CANCELLATION_DEADLINE_PASSED), запись не изменена — OK",
    );

    // Тот же срок без сессии мастера: гость открывает запись по ссылке (`buildOrderOpenUrl`, её получают в письме),
    // хост берёт из неё id заказа, участника и токен и читает заказ одним вызовом `bookings.getOrder` — заказ, услугу
    // и ту же деталь, что у шага мастера. Ссылка содержит токен — в лог её не выводим.
    const link = new URL(
      buildOrderOpenUrl({
        caseId,
        consumerCaseParticipantId: participantId,
        consumerSecurityToken: session.consumerSecurityToken,
      }),
    );
    const byLink = await new TorrowClient({}).bookings.getOrder({
      caseId,
      consumerSecurityToken: link.searchParams.get("securityToken"),
      consumerCaseParticipantId: link.searchParams.get("caseParticipantId"),
    });
    if (
      byLink.detail.cancelScope !== OrderCancelScope.NotAllowed ||
      byLink.detail.cancelDeadline?.getTime() !== tagDeadline.getTime()
    ) {
      throw new Error("bookings.getOrder по ссылке: ожидались cancelScope: notAllowed и тот же срок отмены.");
    }
    console.log("по ссылке гостя: bookings.getOrder — тот же срок отмены и cancelScope: notAllowed — OK");

    // 5. Тот же тег в нижнем регистре (`2880:disablecancelmyparticipation`) — так его мог записать другой клиент,
    //    например при ручной правке тегов. SDK такой тег не пишет: настройки он записывает каноническим именем, а
    //    `addTags` / `updateTags` теги настроек отклоняют. Поэтому пример пишет его как тот клиент — прямым запросом
    //    `raw` с проверкой версии услуги. Имя настройки в теге SDK и сервер читают без учёта регистра: итог тот же.
    const tagged = await owner.services.get(serviceId);
    const ordinaryTags = (tagged.tags ?? []).filter((tag) => !/:DisableCancelMyParticipation$/i.test(tag));
    await owner.raw.put("/api/v1/services/{torrowId}/tags", {
      path: { torrowId: serviceId },
      query: { versionToCheck: tagged.meta?.version ?? undefined },
      body: [...ordinaryTags, `${CANCEL_BEFORE_MINUTES}:disablecancelmyparticipation`],
    });
    const lowerCase = await owner.services.getBehaviorSettings(serviceId);
    if (lowerCase.settings.disableCancelMyParticipationBeforeMinutes !== CANCEL_BEFORE_MINUTES) {
      throw new Error("Тег в нижнем регистре не прочитан как срок отмены.");
    }
    const { detail: lowerCaseDetail } = await guest.bookings.getOrder(guestOrder);
    if (
      lowerCaseDetail.cancelScope !== OrderCancelScope.NotAllowed ||
      lowerCaseDetail.cancelDeadline?.getTime() !== tagDeadline.getTime()
    ) {
      throw new Error("Тег в нижнем регистре: ожидались cancelScope: notAllowed и тот же срок отмены.");
    }
    await expectCancelRefused(guest, session, ApiErrorName.CaseCancellationDeadlinePassed);
    if ((await bookingState(owner, caseId, participantId)) !== booked) {
      throw new Error("Отказ в отмене по тегу в нижнем регистре изменил запись.");
    }
    console.log("тег в нижнем регистре: та же настройка и тот же срок — CancelNotAllowed от сервера — OK");

    // 6. Владелец снимает срок отмены. `updateBehaviorSettings` заменяет все настройки: из прочитанного полного
    //    снимка (без problems) убирается только срок отмены, остальные сохраняются; тег срока в любом регистре
    //    удаляется. Проверка версии — по прочитанному снимку. Теперь гость может отменить запись до начала: окна
    //    закрытия у заказа нет, и срок — само начало записи (подпись «Отменить можно до …»). Пример не отменяет:
    //    заказ нужен для следующего шага.
    if (lowerCase.problems.length > 0) {
      throw new Error("Настройки услуги прочитаны с проблемами — снимок не полный.");
    }
    const withoutDeadline = { ...lowerCase.settings };
    delete withoutDeadline.disableCancelMyParticipationBeforeMinutes;
    await owner.services.updateBehaviorSettings(serviceId, withoutDeadline, { versionToCheck: lowerCase.version });
    const { detail: withoutTag } = await guest.bookings.getOrder(guestOrder);
    if (
      withoutTag.cancelScope !== OrderCancelScope.WholeOrder ||
      withoutTag.cancelDeadline?.getTime() !== slot.from.getTime()
    ) {
      throw new Error(
        `Без срока отмены: ожидались cancelScope: wholeOrder и срок ${slot.from.toISOString()} (начало).`,
      );
    }
    console.log(`срок снят: cancelScope: wholeOrder, «Отменить можно до ${slot.from.toISOString()}» (начало) — OK`);

    // 7. Окно закрытия заказа. Заказ при создании копирует `registrationClose` услуги, и срок отмены считается по
    //    копии в заказе: не позже `начало − registrationClose`. Владелец закрывает окно за двое суток до начала уже
    //    после записи — так организатор переносит срок отмены для конкретного заказа. Срок прошёл: сервер отказывает
    //    другой ошибкой — по окну закрытия; причина в SDK та же. Срок SDK — снова за двое суток до начала.
    await owner.cases.patch(caseId, { registrationClose: CANCEL_BEFORE_SECONDS });
    const { detail: withWindow } = await guest.bookings.getOrder(guestOrder);
    if (
      withWindow.cancelScope !== OrderCancelScope.NotAllowed ||
      withWindow.cancelDeadline?.getTime() !== tagDeadline.getTime()
    ) {
      throw new Error("Окно закрытия: ожидались cancelScope: notAllowed и срок за двое суток до начала.");
    }
    await expectCancelRefused(guest, session, ApiErrorName.CaseRegistrationFinished);
    if ((await bookingState(owner, caseId, participantId)) !== booked) {
      throw new Error("Отказ в отмене по окну закрытия изменил запись.");
    }
    console.log(
      "окно закрытия заказа: cancelScope: notAllowed, CancelNotAllowed от сервера " +
        "(CASE_REGISTRATION_HAS_ALREADY_FINISHED), запись не изменена — OK",
    );

    // 8. Владелец услуги отменяет заказ целиком: владельца и менеджера заказа сроки отмены не ограничивают.
    const canceled = await owner.cases.cancelCase(caseId, { userMessage: "Отмена организатором после срока" });
    if (canceled.caseState !== CaseState.Canceled) {
      throw new Error(`Владелец: ожидался заказ Canceled, пришёл ${canceled.caseState}`);
    }
    caseCanceled = true;
    console.log("владелец услуги: отмена заказа после срока — Canceled — OK");

    console.log("bookings cancel-deadline — OK");
  } finally {
    // Очистка и при ошибке сценария: заказ (отмена, если сценарий не дошёл до неё, и удаление владельцем услуги),
    // мастер, услуга. Ошибка очистки выводится, но не скрывает первичную ошибку сценария.
    if (caseId) {
      if (!caseCanceled) {
        try {
          await owner.cases.cancelCase(caseId, { userMessage: "Очистка временного SDK-примера" });
        } catch (error) {
          console.error(`cleanup cancel case ${caseId}:`, error);
        }
      }
      try {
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
  console.error("bookings cancel-deadline — FAILED");
  console.error(error);
  process.exit(1);
});
