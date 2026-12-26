/**
 * Гостевая запись на событие без входа — `cases.caseParticipationCheckIn` → токен записи → чтение и отмена участия.
 * Владелец создаёт публичное событие, на которое можно записаться без входа. Регистрация открывается не сразу: когда
 * она откроется и открыта ли сейчас, страница события узнаёт по уже прочитанному событию функцией `orderActions`
 * (`registrationOpensAt`, `isRegistrationOpen`, `registrationClosesAt`) без запросов; запись до открытия сервер
 * отклоняет (`ApiErrorName.CaseRegistrationNotStarted`). После открытия гость записывается по контактным данным и
 * получает токен записи (`consumerSecurityToken`). По токену и id своего участия гость читает событие
 * со своим участием и отменяет участие. Без токена та же отмена — отказ `AccessDenied`: значимые действия без входа
 * сервер выполняет только с токеном на этот объект.
 * Ссылка, по которой гость позже откроет событие, — `buildOrderOpenUrl` (страница заказа и события одна).
 * Пример создаёт своё событие, проверяет участие гостя глазами владельца и удаляет событие.
 * Запуск: npx tsx --env-file=.env examples/node/item-cases/event-guest-check-in.ts
 * @exampleMutates true
 */
import {
  ApiErrorName,
  buildOrderOpenUrl,
  CaseParticipantState,
  CaseParticipantType,
  CaseState,
  CaseType,
  InformationFieldRequirementType,
  InformationFieldType,
  orderActions,
  PublicityType,
  TorrowClient,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  UserAccessLevel,
  type CaseItemForCreate,
  type CheckInReq,
  type InformationFieldRequirements,
  type InformationFieldValue,
  type OrderActions,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

/** Длительность события — 1 час. */
const HOUR_MS = 60 * 60 * 1000;

/** Регистрация открывается за час до начала события (`registrationOpen`, секунды до начала). */
const REGISTRATION_OPEN_SECONDS = 3600;

/**
 * Поля участника события: имя и email, оба обязательны. Без входа сервер записывает гостя только туда, где среди
 * обязательных полей есть телефон или email (`MainPhone` / `MainEmail`): по ним организатор свяжется с гостем.
 */
const participantFields: InformationFieldRequirements = {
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

/** Контактные данные гостя. Домен example.com почту не доставляет. */
const guestFields: InformationFieldValue[] = [
  {
    participationFieldType: InformationFieldType.FullName,
    name: "ФИО",
    value: "Гость события SDK",
  },
  {
    participationFieldType: InformationFieldType.MainEmail,
    name: "Email",
    value: "sdk-event-guest@example.com",
  },
];

/** Запись гостя без входа: один потребитель только с контактными данными. */
const guestCheckIn: CheckInReq = {
  caseParticipants: [
    {
      caseParticipantType: CaseParticipantType.Consumer,
      contactInformation: { fields: guestFields },
    },
  ],
};

/**
 * Состояние участия гостя глазами владельца события: строка гостя (по id его участия) в списке участников
 * `cases.listCaseParticipants`; `undefined` — такого участия нет.
 */
async function guestStateForOwner(
  owner: TorrowClient,
  caseId: string,
  participantId: string,
): Promise<CaseParticipantState | null | undefined> {
  const participants = await owner.cases.listCaseParticipants(caseId);
  const guestEntry = participants.find((entry) => entry.caseParticipation?.id === participantId);

  return guestEntry?.caseParticipation?.caseParticipantState;
}

/**
 * Подпись страницы события о закрытой регистрации: «Регистрация откроется …» — только если открытие ещё впереди;
 * иначе (окно уже закрылось, событие отменено или завершено — момент открытия тогда в прошлом) — «Регистрация закрыта».
 * При открытой регистрации подписи нет.
 */
function registrationNote(actions: OrderActions, now: Date): string | undefined {
  if (actions.isRegistrationOpen) {
    return undefined;
  }
  const opensAt = actions.registrationOpensAt;

  return opensAt && opensAt > now ? `Регистрация откроется ${opensAt.toISOString()}` : "Регистрация закрыта";
}

/**
 * Гость записывается до открытия регистрации: сервер отказывает (`Conflict`, имя ошибки сервера
 * `CASE_REGISTRATION_HAS_NOT_STARTED_YET` — `http.apiErrorName`), и участников события не прибавилось (список
 * участников глазами владельца). Другую ошибку пример не ждёт.
 */
async function expectCheckInNotStarted(guest: TorrowClient, owner: TorrowClient, caseId: string): Promise<void> {
  const participantsBefore = (await owner.cases.listCaseParticipants(caseId)).length;
  try {
    await guest.cases.caseParticipationCheckIn(caseId, guestCheckIn);
  } catch (error) {
    if (
      !(error instanceof TorrowSdkError) ||
      error.category !== TorrowSdkErrorCategory.Conflict ||
      error.http?.apiErrorName !== ApiErrorName.CaseRegistrationNotStarted
    ) {
      throw error;
    }
    const participantsAfter = (await owner.cases.listCaseParticipants(caseId)).length;
    if (participantsAfter !== participantsBefore) {
      throw new Error(`Отказ записи изменил число участников события: ${participantsBefore} → ${participantsAfter}.`);
    }

    return;
  }
  throw new Error("Запись до открытия регистрации: ожидался отказ сервера CASE_REGISTRATION_HAS_NOT_STARTED_YET.");
}

async function main(): Promise<void> {
  const { client: owner } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/event-guest-check-in" });
  const profileId = (await owner.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один профиль пользователя.");
  }

  let caseId: string | undefined;
  try {
    // 1. Событие завтра на час. Запись без входа разрешает `checkinPermission.userAccessLevel: Unauthenticated`,
    //    поля участника — имя и обязательный email. Клиентскую базу (`clientGroupId`) SDK не задаёт: без неё сервер
    //    записывает гостя, но не заносит его в базу контактов организатора. Гостю событие доступно только публичным.
    //    Регистрация открывается за час до начала (`registrationOpen`), то есть завтра.
    const beginDate = new Date(Date.now() + 24 * HOUR_MS);
    beginDate.setUTCMinutes(0, 0, 0);
    const eventDraft: CaseItemForCreate = {
      name: `SDK гостевая запись на событие (${Date.now()})`,
      beginDate,
      endDate: new Date(beginDate.getTime() + HOUR_MS),
      caseType: CaseType.Time,
      caseState: CaseState.TimeControlled,
      checkinPermission: { userAccessLevel: UserAccessLevel.Unauthenticated },
      participateFieldRequirements: participantFields,
      registrationOpen: REGISTRATION_OPEN_SECONDS,
    };
    const created = await owner.cases.create(eventDraft, {
      profileId,
      publicityType: PublicityType.PublicAvailable,
    });
    caseId = created.id ?? undefined;
    if (!caseId) {
      throw new Error("Созданное событие не содержит id.");
    }
    console.log(JSON.stringify({ caseId }));

    // 2. Страница события до открытия регистрации (сейчас — примерно за сутки до начала, открытие — за час до него):
    //    гость читает событие и узнаёт момент открытия из проекции `orderActions` по уже прочитанному событию, без
    //    запросов — подпись «Регистрация откроется …» без своего правила окна. У события нет услуги — `null` вместо
    //    неё. Моменты окна от текущего момента не зависят, признак — зависит. Запись сейчас сервер отклоняет.
    const guest = new TorrowClient({});
    const opensAt = new Date(beginDate.getTime() - REGISTRATION_OPEN_SECONDS * 1000);
    const beforeOpen = orderActions(null, await guest.cases.get(caseId));
    const beforeOpenNote = registrationNote(beforeOpen, new Date());
    if (beforeOpen.registrationOpensAt?.getTime() !== opensAt.getTime() || !beforeOpenNote?.includes("откроется")) {
      throw new Error(`До открытия регистрации: ожидалось «Регистрация откроется ${opensAt.toISOString()}».`);
    }
    console.log(`до открытия регистрации: «${beforeOpenNote}» — OK`);
    await expectCheckInNotStarted(guest, owner, caseId);
    console.log("гость: запись до открытия регистрации — отказ сервера CASE_REGISTRATION_HAS_NOT_STARTED_YET — OK");

    // `registrationOpen` = 0 — открытие в момент начала: записаться заранее нельзя (без ограничения открытия —
    // `null`, а не 0). Сервер тоже отклоняет запись.
    await owner.cases.patch(caseId, { registrationOpen: 0 });
    const atStart = orderActions(null, await guest.cases.get(caseId));
    const atStartNote = registrationNote(atStart, new Date());
    if (atStart.registrationOpensAt?.getTime() !== beginDate.getTime() || !atStartNote?.includes("откроется")) {
      throw new Error(`registrationOpen = 0: ожидалось «Регистрация откроется ${beginDate.toISOString()}».`);
    }
    await expectCheckInNotStarted(guest, owner, caseId);
    console.log("registrationOpen = 0: регистрация откроется в момент начала, сервер отказывает так же — OK");

    // Владелец снимает ограничение открытия (`registrationOpen: null`): регистрация открыта сразу и идёт до конца
    // события (у события со временем закрытие — от конца, `registrationClose` не задан).
    await owner.cases.patch(caseId, { registrationOpen: null });
    const opened = orderActions(null, await guest.cases.get(caseId));
    const endDate = new Date(beginDate.getTime() + HOUR_MS);
    if (
      registrationNote(opened, new Date()) !== undefined ||
      opened.registrationOpensAt !== undefined ||
      opened.registrationClosesAt?.getTime() !== endDate.getTime()
    ) {
      throw new Error(
        `registrationOpen = null: ожидалась открытая регистрация до конца события, ${JSON.stringify(opened)}.`,
      );
    }
    console.log(`registrationOpen = null: регистрация открыта, «идёт до ${endDate.toISOString()}» — OK`);

    // 3. Гость без входа (клиент без access token) записывается одним потребителем только по контактным данным: без
    //    `registrarProfileId`, `profileId` и карты лояльности — такие записи сервер принимает только со входом.
    //    Токен записи сервер выдаёт, когда без входа записан ровно один потребитель, — у его участия.
    const checkedIn = await guest.cases.caseParticipationCheckIn(caseId, guestCheckIn);
    const guestEntry = checkedIn.find((entry) => entry.consumerSecurityToken);
    const securityToken = guestEntry?.consumerSecurityToken;
    const participantId = guestEntry?.id;
    if (checkedIn.length !== 1 || !securityToken || !participantId) {
      throw new Error(`Запись без входа: ожидалось одно участие с токеном, пришло ${checkedIn.length}.`);
    }

    // Токен — секрет гостя, как пароль: хост хранит его сам и в лог не выводит.
    console.log(`гость записан без входа: участие ${participantId}, токен записи получен — OK`);

    // 4. Владелец видит гостя среди участников события.
    const registered = await guestStateForOwner(owner, caseId, participantId);
    if (registered !== CaseParticipantState.Registered) {
      throw new Error(`Владелец: ожидалось участие гостя Registered, пришло ${registered}.`);
    }
    console.log("владелец: гость среди участников, Registered — OK");

    // 5. Гость читает событие со своим участием: токен и id участия. Без id участия сервер не знает, чьё участие
    //    показать; токен не привязан к участию, поэтому с ним передают только id участия самого гостя.
    const asGuest = await guest.cases.get(caseId, {
      securityToken,
      caseParticipantId: participantId,
    });
    const ownParticipation = asGuest.personalInfo?.caseParticipant;
    if (ownParticipation?.id !== participantId) {
      throw new Error("Гость не видит своего участия в событии.");
    }
    console.log(`гость: cases.get по токену — своё участие ${ownParticipation.caseParticipantState} — OK`);

    // 6. Ссылка, по которой гость позже откроет событие в веб-приложении Torrow (её отправляют гостю, например, в
    //    письме): страница события с id участия и токеном. Ссылка содержит токен — в лог её не выводим.
    const openUrl = new URL(
      buildOrderOpenUrl({
        caseId,
        consumerCaseParticipantId: participantId,
        consumerSecurityToken: securityToken,
      }),
    );
    if (
      !openUrl.pathname.endsWith(`/case;id=${caseId}`) ||
      openUrl.searchParams.get("caseParticipantId") !== participantId ||
      openUrl.searchParams.get("securityToken") !== securityToken
    ) {
      throw new Error("Ссылка открытия события: ожидались страница события, id участия и токен.");
    }
    console.log("ссылка открытия события собрана (токен в лог не выводится) — OK");

    // 7. Без токена гость отменить участие не может: отмена — значимое действие, без входа сервер выполняет его
    //    только с токеном на это событие и отказывает `AccessDenied`, ничего не меняя. Другую ошибку пример не ждёт.
    let refused = false;
    try {
      await guest.cases.cancelCaseParticipation(caseId, { consumerIdList: [participantId] });
    } catch (error) {
      if (!(error instanceof TorrowSdkError) || error.category !== TorrowSdkErrorCategory.AccessDenied) {
        throw error;
      }
      refused = true;
    }
    if (!refused) {
      throw new Error("Отмена без токена: ожидался отказ AccessDenied.");
    }
    if ((await guestStateForOwner(owner, caseId, participantId)) !== CaseParticipantState.Registered) {
      throw new Error("Отказ в отмене без токена изменил участие гостя.");
    }
    console.log("гость: отмена без токена — AccessDenied, участие не изменилось — OK");

    // 8. С токеном (в теле запроса) гость отменяет своё участие: в списке — только id его участия. Сроки отмены
    //    сервер проверяет и гостю; у этого события окна закрытия нет, отмена открыта.
    await guest.cases.cancelCaseParticipation(caseId, {
      consumerIdList: [participantId],
      securityToken,
    });
    const canceled = await guestStateForOwner(owner, caseId, participantId);
    if (canceled !== CaseParticipantState.Canceled) {
      throw new Error(`После отмены по токену ожидалось участие Canceled, пришло ${canceled}.`);
    }
    console.log("гость: отмена участия по токену — владелец видит Canceled — OK");

    console.log("event-guest-check-in — OK");
  } finally {
    // Очистка и при ошибке сценария: владелец удаляет событие вместе с участием гостя. Ошибка очистки выводится, но
    // не скрывает первичную ошибку сценария.
    if (caseId) {
      try {
        await owner.cases.delete(caseId);
      } catch (error) {
        console.error(`cleanup case ${caseId}:`, error);
      }
    }
  }
}

main().catch((error: unknown) => {
  console.error("event-guest-check-in — FAILED");
  console.error(error);
  process.exit(1);
});
