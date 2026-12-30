# Мастер записи: `client.bookings`

Руководство для приложений и агентов: как устроен мастер записи на услугу и как его правила связаны между собой.
Контракт каждого метода и поля — в JSDoc (`index.d.ts`); здесь — общая картина и ссылки на символы, где правило
описано. Сценарии — `examples/node/booking/via-wizard/`.

## Модель

Мастер не хранит состояние. Хост держит **сессию** (`BookingWizardSession`) и передаёт её в каждый вызов; метод
возвращает новую сессию, переданная не меняется. Сессия переживает `JSON.stringify` (даты восстанавливаются,
испорченная — `SessionInvalid`). Единственный секрет в ней — гостевой `consumerSecurityToken`.

Сессия состоит из:

- **выбора** (`selection`, `BookingSelection`) — принятых решений: ресурсы по группам, пропуски, слот или пожелание
  по времени, способ оплаты, клиент;
- **снимков** — услуги, ресурсов, способа оплаты, карты и контакта клиента: то, что уже прочитано, мастер не
  перечитывает. Хост может передать снимок сам (строку `list*` в ответе на шаг);
- **развёртки шагов** (`expandedSteps`) и **зоны записи** (`timeZone`), определённых один раз в `start`;
- после `create` — **заказа** (`caseId`) и, у гостя, токена и участника.

## Жизненный цикл

```text
start ──► InputRequired ──next(choice)──► … ──► ReadyToCreate ──create──► next ──► PaymentRequired ──next──► Completed
              │                                                                       (оплата по paymentUrl)
              ├─► AuthRequired (гостю нужен вход) ──вход──► next
              └─► Blocked (запись невозможна: RegisterForSession, InvalidHiddenStep)
```

Хост ветвится по `step.status` (`BookingWizardStatus`), при `InputRequired` — по `step.kind`. Кандидаты шага — не в
шаге, а в `listResources` / `listSlots` / `listPaymentResources` / `listLoyaltyCards`. Создание заказа — всегда
решение хоста: `next` заказов не создаёт.

После создания тот же `next` только сообщает об оплате; заказ без сессии («Мои записи», ссылка гостя) открывает
`getOrder`. Изменение и отмена созданного заказа — `changeOrder` и `cancel`.

## Порядок шагов

До заказа: шаги `Resource` и `Time` в порядке `stepOrder` услуги → `Payment` → `Consumer` → `ReadyToCreate`.
`Payment` всегда последний шаг развёртки и есть ровно у услуги с группой оплаты. На порядок хост может опираться
(нумерация, «Назад»). Мастер не подставляет способ оплаты, даже единственный; единственного кандидата других шагов
тоже выбирает хост.

Шаги закрываются без хоста, когда выбирать нечего:

- **автовыбор**: скрытый шаг с автовыбором или поздней привязкой группы закрывается сам строкой «любой
  ресурс»; видимый шаг такой группы сам не закрывается — он приходит хосту с `anyResourceAllowed: true`;
- **скрытые группы**: необязательная без решения отмечается пропущенной; обязательная без автовыбора и без
  ресурса даёт `Blocked` / `InvalidHiddenStep`;
- **шаг Consumer** пропускается, если пустых видимых полей нет.

## Ответ на шаг и каскад

`next(session, choice)` принимает ответ на шаг **одного вида** (`choice.kind`), не обязательно текущего. Ответ на
более ранний шаг заменяет его решение; решения последующих шагов сбрасываются, **только если решение
изменилось** — что сброшено, перечисляет `result.clearedStepKinds`. Не сбрасываются: группы, заданные при старте,
скрытые группы и подстановка клиента по умолчанию. Правила по видам — `BookingWizardResourceChoice`,
`BookingWizardTimeChoice`, `BookingWizardPaymentChoice`, `BookingWizardConsumerChoice`.

Ресурсы группы — **полный набор** (`resources`), **пропуск** необязательной группы (`resources: []`) или **«любой»**
(`any: true`, только при `anyResourceAllowed`). Количество без `amount` — `defaultResourceAmount` снимка. Лимиты
набора — `resourceGroupLimits(group)`; нарушение — `ResourceChoiceOutOfRange`, хост задаёт вопрос шага снова.

Длина интервала в режимах интервала шага `Time` — `detail.rangeLimits`: пределы для текущего пользователя (у владельца
и менеджера услуги их нет), интервал вне пределов отклоняет `create` (`TimePeriodOutOfRange`). Те же пределы без
мастера — `bookingTimeRangeLimits(service)` по услуге, прочитанной от имени пользователя (`undefined` — длину не
выбирают).

## Данные, которые хост знает заранее

Ссылка на запись или контекст приложения дают данные не от пользователя. Их передают в `start`:

| Опция `start` | Что делает | Где хранится |
| --- | --- | --- |
| `resourceGroups` | ресурсы групп, в том числе скрытых; группа **закреплена** — шага нет, каскад не сбрасывает | `selection.presetResourceGroupIds` |
| `consumerFields` | поля клиента, в том числе скрытые (`*`); источник черновика `Preset` | `selection.presetConsumerFields` |
| `choice` | обычный ответ на один шаг, ничего не закрепляет | `selection` |
| `timeZone` | зона записи | `session.timeZone` |

Ресурс скрытой группы и значения скрытых полей можно передать и позже — ответом на шаг `Resource` / `Consumer` в
любом `next` до заказа. Пустое обязательное скрытое поле проверяет только `create` (`ConsumerDataInsufficient`).

## Клиент записи

Шаг Consumer отдаёт все требования услуги одним списком (`draftFields`, скрытые — с `isHidden: true`) с источником
значения: ответ пользователя → заданные при старте → карта лояльности → профиль. Нужен ли шаг, решают только
видимые поля. У услуги с группой оплаты среди требований всегда есть контакт для чека.

Пользователю с access token мастер подставляет **клиента по умолчанию** — свой профиль
(`BookingConsumerSelection.profileId`). Гость (без токена) записывается сам; если услуга требует подтверждённый
контакт — `AuthRequired`. Гостю недоступна услуга не `PublicAvailable` / `Link` и услуга с CRM без обязательного
телефона или email (по нему сервер находит клиента гостя в CRM) — `AuthenticationRequired` до применения выбора; после
создания заказа гостю с токеном этот отказ не приходит.

**Карта на услуге с CRM.** Вошедшему клиенту мастер сам подставляет его личную карту в первой системе лояльности
услуги; администратор указывает клиента картой или полями. Без карты сервер при `create` ищет карту клиента по его
учётной записи или по телефону и email полей и, не найдя, выпускает новую. Если все системы услуги выпускают карты
вручную или ни одна не действует на дату начала заказа, выпустить карту нельзя — отказ `create` с причиной
`BookingWizardErrorReason.LoyaltyCardRequired` (`InvalidState`). Заранее SDK этого не знает: найдёт ли сервер карту,
выясняется только при записи.

## Создание заказа и исход отказа

`create(session, options)` проверяет выбор до запроса создания. Итог — в
`result.caseItem` (цена — `caseItem.caseSummary`, не `priceInfo`); оценку цены (`estimatePrice`) с ценой заказа SDK
не сверяет — рецепт «Сверка цены после создания» в [capability-map](../agents/capability-map.md).

Отказ читают по стадии `error.failureAt` ([«Исход отказа»](#исход-отказа-create-changeorder-и-cancel)) и effect шага
`PaymentProviderEffectStep.CreateOrder`, а не по HTTP-статусу:

| Стадия | Effect | Когда | Что делать |
| --- | --- | --- | --- |
| `BeforeWrite` | `NotApplied` | запрос создания не отправлялся: проверка выбора, сбой чтения услуги или профилей, нет токена | сбой сети или сервера — повторить `create`; отказ с причиной — исправить выбор |
| `Write` | `NotApplied` | сервер отказал до записи заказа (время, ресурс, количество — `Conflict`, `getServiceOrderConflictReason`; ресурс не привязан к услуге — `InvalidInput` с именем `ApiErrorName.ResourceNotLinkedToService`, текст — `serverError.message`; не выбран способ оплаты) или подтвердил откат (например, `LoyaltyCardRequired` — нужна карта лояльности; `Conflict` с именем `ApiErrorName.MaxNumberOfConsumers` — не хватает мест, `ConsumerCaseTooClose` — у клиента есть близкая запись на эту услугу) | исправить выбор и снова `create`; при `LoyaltyCardRequired` — сначала карта клиента |
| `Write` | `Unknown` | сбой сети, отмена, отказ оплаты без подтверждённого отката, ответ без id заказа | заказ мог быть создан: сначала проверить заказы пользователя |

Подробности, включая то, что остаётся на сервере после отказа, — field-docs шага
(`paymentProviderEffectStepFieldDocEntries`, `@torrow/sdk-docs`).

## После создания

`next(session)` возвращает `PaymentRequired` (открыть `detail.paymentUrl`, затем снова `next`) или `Completed`.
Деталь — `BookingOrderDetail`: оплата (`OrderPayment`), статус для показа (`orderStatus`) и действия с заказом
(`orderActions`: перенос, смена ресурсов, отмена).

### Гостевой доступ к заказу

`create` гостем сохраняет в сессии (`BookingWizardSession`) два значения из ответа создания: `consumerSecurityToken` — единственный ключ
гостя к заказу (сейчас действует год), и `consumerCaseParticipantId` — его участника (чтение заказа с токеном его не
отдаёт). Мастер подставляет их сам; вне мастера хост передаёт их в `bookings.getOrder`, `cases.get`,
`cases.getCaseParticipant` и в ссылку `buildOrderOpenUrl`.

| Вызов | Токен | Id участника |
| --- | --- | --- |
| без Bearer (гость) | во всех запросах к заказу: чтение (`next` после `create`, `changeOrder`, `cancel`, `listSlots` переноса), участник, `updateorderinfo` / `updateorder` | вместе с токеном: участие (`personalInfo.caseParticipant`), билет и оплата |
| с Bearer | не передаётся никогда, в том числе в `cancel`: запрос шёл бы с правами гостевого токена (состав заказа молча не применялся бы, администратор отменял бы со сроком гостя) | не нужен: пользователь видит своё участие |

Без id участника гость видит заказ и его операции, но не своё участие: отменить он может только заказ целиком (при
`CaseCancel` в операциях — единственный клиент), своё участие — нет (`cancelScope` `NotAllowed`); в детали оплаты только `hasPayment`, сумма и `pendingPayment` без
способа оплаты (`Online` без ссылки), без `paymentUrl` и `ticketState`.
Токен — секрет: не логируйте, ссылку с ним отдавайте только самому гостю. Id участника без токена бесполезен (сервер
отвечает `AccessDenied`).

**Гость вошёл после записи.** Запись по контактным данным сервер обычно не считает записью вошедшего пользователя, а
мастер с Bearer токен заказа не передаёт. Поэтому у клиента с `getAccessToken` перенос и отмена недоступны
(`rescheduleAllowed: false`, `cancelScope` `NotAllowed`) или заказ не читается вовсе (`AccessDenied`). Ведите такую
запись той же сессией мастера через клиент без `getAccessToken`: он передаёт токен заказа и при чтении, и при переносе, и
при отмене.

```ts
import { TorrowClient, type BookingTimePeriod, type BookingWizardSession } from "@torrow/sdk-client";

// Без getAccessToken: мастер передаёт токен заказа из сессии. Остальные настройки — как у основного клиента.
const guestClient = new TorrowClient();

/** Переносит запись, которую гость сделал до входа; `false` — перенос недоступен. */
export async function moveGuestBooking(session: BookingWizardSession, timePeriod: BookingTimePeriod): Promise<boolean> {
  const { session: current, detail } = await guestClient.bookings.getOrder(session);
  if (!detail.rescheduleAllowed) {
    return false;
  }
  await guestClient.bookings.changeOrder(current, { timePeriod });

  return true;
}
```

Отмена — так же: `guestClient.bookings.cancel(session)`. Записи, сделанные после входа, ведите клиентом с
`getAccessToken`, даже если в сессии есть `consumerSecurityToken`: `create` сохраняет его и вошедшему.

## Изменение и отмена заказа

Право на действие — операции заказа, прочитанного от имени вызывающего, а не роль; заранее его показывают
`detail.rescheduleAllowed`, `resourcesChangeAllowed` и `cancelScope` (`orderActions`). Клиент переносит заказ, только
пока он в нём единственный неотменённый клиент, с прежней длительностью и стоимостью; заказ с несколькими клиентами
переносит организатор — владелец, менеджер, держатель `UpdateOrder` или исполнитель. Организатору можно перенести заказ и
на время с другой стоимостью, а сменить длительность — через `services.updateOrderInfo`: мастер при переносе не меняет её
никому.

Перед записью SDK читает заказ и проверяет правила сервера, а также правила SDK, которых сервер не проверяет (сеанс и
обращение не переносятся, запрет переноса настройкой услуги `disableUpdateOrderTimeBeforeMinutes`); отказы сервера до записи приходят теми же причинами
(`BookingWizardErrorReason`). Два правила проверяет только сервер, тоже до записи: стоимость при переносе клиентом
(`OrderPriceChange`) и близкую запись клиента (`Conflict` без причины, `ApiErrorName.ConsumerCaseTooClose`). Если ресурс
заказа отвязали от услуги, отказывает чтение слотов или запись: `InvalidInput` без причины,
`ApiErrorName.ResourceNotLinkedToService`, заказ не изменён. Текст для пользователя у всех этих отказов —
`error.publicMessage`.

После переноса сервер может заново подобрать ресурс группы-очереди: новый состав — в `selection` результата, и
`listSlots` по сессии до и после переноса могут разойтись.

| Вход `changeOrder` | Запрос | Проверки до записи | Проверяет только сервер, заказ не изменён |
| --- | --- | --- | --- |
| `{ timePeriod }` | `updateorderinfo` (путь приложения для всех ролей) | `RescheduleNotAllowed`, `OrderDurationChange`, `SlotUnavailable` | `OrderPriceChange`, `ApiErrorName.ConsumerCaseTooClose`, `ApiErrorName.ResourceNotLinkedToService` |
| `{ resourceGroups }` | `updateorder` с полным составом | `ResourcesChangeNotAllowed`, набор группы, `ResourceUnavailable` | `ApiErrorName.ResourceNotLinkedToService` |
| оба | одна запись `updateorder` | всё выше — на новое время и новый состав | как у `{ timePeriod }` |

Время для переноса — `listSlots` по сессии с заказом; время для нового состава — `listSlots(session, { searchPeriod,
resourceGroups })` с тем же списком, что уйдёт в `changeOrder`. Заказ, уже загруженный `getOrder`, передайте в
`listSlots(…, { caseItem })`: окно переноса будет точным и без повторного чтения.

Смена ресурсов заказчиком и гостем сейчас невозможна — у них нет `UpdateOrder` (ограничение сервера). SDK роль не
проверяет: после доработки сервера смена ресурсов заработает без изменений SDK.

`cancel` выбирает путь по операциям заказа: `CaseCancel` — отмена заказа целиком, иначе отмена своего участия.
Срок отмены проверяет сервер (`CancelNotAllowed`, `request: Started`).

### Исход отказа `create`, `changeOrder` и `cancel`

Каждый метод читает данные, проверяет правила и делает одну запись. Любой его отказ несёт стадию `error.failureAt`
(`BookingFailureAt`) и состояние шага записи в `effects`:

| `failureAt` | Запись | Effect шага | Что делать |
| --- | --- | --- | --- |
| `BeforeWrite` | не отправлялась | `NotApplied` | показать причину или повторить вызов после сбоя сети |
| `Write` | отправлена, исход не известен | `Unknown` | перечитать заказ (после `create` — заказы пользователя), прежде чем повторять |
| `Write` | отправлена, но заказ не создан или не изменён (доказано ответом сервера) | `NotApplied` | показать причину; после `create` и `changeOrder` — исправить выбор |
| `Write` | отправлена и сохранена, но вызов отказал (отказ оплаты в `changeOrder`) | `Applied` | не повторять, перечитать заказ |
| `AfterWrite` | выполнена, отказало действие после неё | `Applied` | не повторять, перечитать заказ |

```ts
import { BookingFailureAt, TorrowSdkError, type BookingWizardSession, type TorrowClient } from "@torrow/sdk-client";

/** Отменяет запись и возвращает сообщение для пользователя. */
export async function cancelBooking(client: TorrowClient, session: BookingWizardSession): Promise<string> {
  try {
    await client.bookings.cancel(session);

    return "Запись отменена.";
  } catch (error) {
    if (error instanceof TorrowSdkError && error.failureAt === BookingFailureAt.BeforeWrite) {
      // Отмена не отправлялась. Отказ мастера объясняет себя сам (например, заказ уже отменён), у сбоя чтения текста нет.
      return error.publicMessage ?? "Не удалось отменить запись, она не изменена. Попробуйте ещё раз.";
    }

    // Отмена отправлена: исход — в effects, при `Unknown` сначала перечитайте заказ.
    throw error;
  }
}
```

`error.request` для этого не подходит: он описывает упавший запрос, а это может быть чтение. Шаги: `create` —
`PaymentProviderEffectStep.CreateOrder`, `changeOrder` — `UpdateOrder`, `cancel` — `BookingCancelEffectStep` (до выбора
пути — оба шага).

## Запись на сеанс

Услугу без `sessionDurationProperties` мастер не ведёт: `start` и каждый `next` до заказа отвечают `Blocked` /
`RegisterForSession`. В сеанс записываются участием в событии сеанса (`client.cases`).
