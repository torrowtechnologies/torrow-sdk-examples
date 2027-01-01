# Настройка услуги для создания заказов

Этот документ помогает перейти от бизнес-сценария к `ServiceItemForCreateOrUpdate`, ресурсам и порядку шагов. Исполняемые варианты находятся в `examples/node/booking/via-order-api/*.ts`.

## Дерево решений

1. Клиент не выбирает время → `ServiceType.Appeal`.
2. Клиент выбирает только начало:
   - состоянием управляет система → `ServiceType.RegisterOnTime`;
   - состоянием управляет исполнитель → `ServiceType.OrderOnTime`.
3. Клиент выбирает начало и окончание:
   - состоянием управляет исполнитель → `ServiceType.Rent`;
   - состоянием управляет система → `ServiceType.AutoRent`.

Тип не является REST-полем. `ServiceBuilder.withType` записывает согласованное сочетание `sessionDurationProperties`; `getServiceType` выполняет обратную классификацию.

```ts
const { body } = ServiceBuilder.create({ name: "Услуга" })
  .withType(ServiceType.RegisterOnTime, { defaultDuration: 600 })
  .addTimeStep()
  .build();
```

Для нестандартного сочетания используйте `withSessionDurationProperties`. `ServiceType.Custom` нельзя передать в `withType`.

| `ServiceType` | Результирующие свойства сессии | Что задать дополнительно |
| --- | --- | --- |
| `Appeal` | `SessionDurationNone` / `TimeSelectionNone` / `Manual` | Время и шаг `Time` не нужны. |
| `RegisterOnTime` | `Sum` / `Consumer` / `Auto` | `defaultDuration`, расписание, шаг `Time`. |
| `OrderOnTime` | `Sum` / `Consumer` / `Manual` | `defaultDuration`, расписание, шаг `Time`. |
| `Rent` | `Custom` / `Consumer` / `Manual` | Расписание; клиент передаёт обе границы интервала. |
| `AutoRent` | `Custom` / `Consumer` / `Auto` | Расписание; клиент передаёт обе границы интервала. |

Во всех пяти случаях начните с `ServiceBuilder.create(service).withType(type, { defaultDuration })`. Затем добавьте ресурсные и временной шаги в пользовательском порядке. В итоговом `ServiceItemForCreateOrUpdate` обязательными для сценария остаются имя, расписание (если выбирается время), группы ресурсов и при необходимости `orderQuote`/`priceProperties`; согласованное `sessionDurationProperties` строит preset.

## Точность шага времени

После выбора `ServiceType` отдельно определите, выбирает клиент только дату или
дату вместе со временем. За это отвечает
`sessionDurationProperties.sessionPrecisionType`:

| `sessionPrecisionType` | `RegisterOnTime` / `OrderOnTime` | `Rent` / `AutoRent` |
| --- | --- | --- |
| `Date` | Одна дата; `getTimeStepUiMode` возвращает `selectDateBegin` | Даты начала и окончания; `selectDateRange` |
| `DateTime` | Дата и время начала; `selectTimeBegin` | Дата и время обеих границ интервала; `selectTimeBegin` |

```ts
const dailyRent = ServiceBuilder.create(service).withType(ServiceType.Rent, {
  sessionPrecisionType: SessionPrecisionType.Date,
});

const hourlyRent = ServiceBuilder.create(service).withType(ServiceType.Rent, {
  sessionPrecisionType: SessionPrecisionType.DateTime,
});
```

Если опция не указана, preset использует `DateTime`. В JSON обе границы остаются
ISO-датами; `Date` означает точность пользовательского выбора, а не другой тип
поля. Для date-only запросов формируйте календарные границы последовательно в
одной временной зоне. Примеры используют полночь UTC, чтобы сериализация не
изменила выбранный день.

Практические пары для сравнения:

- посуточный коттедж (`Rent` + `Date`) —
  [`rent-cottage.ts`](../../examples/node/booking/via-order-api/rent-cottage.ts);
- почасовой офис (`Rent` + `DateTime`) —
  [`rent-office.ts`](../../examples/node/booking/via-order-api/rent-office.ts);
- экскурсия на календарную дату (`RegisterOnTime` + `Date`) —
  [`excursion-date.ts`](../../examples/node/booking/via-order-api/excursion-date.ts);
- экскурсия на точное время (`RegisterOnTime` + `DateTime`) —
  [`excursion-datetime.ts`](../../examples/node/booking/via-order-api/excursion-datetime.ts).

## Как выбрать тип ресурса

| Бизнес-смысл | `usageType` | Количество и занятость |
| --- | --- | --- |
| Вариант или состав услуги | `Specification` | Добавляет длительность и цену; не занимает остаток на интервале. |
| Специалист, помещение, рабочее место | `Rent` | `amountProperties.totalAmount` ограничивает одновременную доступность. |
| Товар со складским остатком | `Sale` | В заказе количество задаётся через `BookingResourceReq.amount`. |
| Способ оплаты | `Payment` | Особая группа плюс шаг `Payment`; реальное списание не выполняется вызовом `createOrder`. |

`ResourceGroup.minResources`/`maxResources` ограничивают число разных выбранных ресурсов. `maxTotalAmount` ограничивает суммарное количество, а `BookingResourceReq.amount` задаёт количество конкретной позиции.

Ресурс связывается с уже сохранённой услугой через `ResourceBuilder.attachToService` при создании или `resources.upsertServiceLink`, если он уже есть. Ресурсы группы читает `services.getServiceResources`: сервер находит их по связям. `resourceGroupList.resourceIdList` обычной группы не заполняйте: сервер его тоже не заполняет, и связь он не заменяет — запись на ресурс без связи сервер отклоняет (`ApiErrorName.ResourceNotLinkedToService`, `InvalidInput`). Непустой список обычной группы SDK отклоняет при настройке услуги: `InvalidInput`, `ServiceConfigurationViolationCode.ResourceIdListNotAllowed`.

## Порядок шагов

- Ресурс определяет длительность заказа → ресурсный шаг до времени.
- Доступность ресурса зависит от интервала → время до ресурсного шага.
- Следующий ресурс зависит от предыдущего → отдельные группы, `usageCondition` у зависимого ресурса и выбранные ранее id в `SearchServiceResourcesReq.resourceIds`.
- Оплата → шаг `Payment` после выбора состава и времени.

`ServiceBuilder` сохраняет порядок вызовов как последовательные `stepOrder`. После чтения услуги используйте `sortStepDescriptionsByOrder` и `getResourceGroupIdFromStep`, а не фиксированный порядок в прикладном коде.

В production-потоке удобнее вызвать `expandBookingWizardSteps(service)`: результат уже учитывает серверный `stepOrder`, `ResourceGroupId`, скрытые параметры и вырожденные ресурсные шаги. Ответ `getCheckInSchedule` с `type: CheckInScheduleType.FreeTimeSlots` фильтруйте через `getFreeCheckInSlots`, чтобы получить интервалы с обязательными `from`/`to`.

Зависимость ресурса задавайте через `ResourceBuilder.setUsageCondition(UsageConditionType.Additional, selectedResourceIds)`. При запросе следующей группы всё равно передавайте ранее выбранные ID в `SearchServiceResourcesReq.resourceIds`: builder настраивает ресурс, но не выполняет HTTP и не ведёт состояние wizard.

## Длительность, цена и ограничения

- `RegisterOnTime` и `OrderOnTime`: базовая длительность плюс длительность выбранных `Specification`/`Sale`, умноженная на `amount`.
- `Rent` и `AutoRent`: клиент задаёт произвольный интервал; `sessionDurationType` равен `Custom`.
- Для `Rent` цена при ненулевой длительности ресурса пропорциональна интервалу: `salePrice × amount × caseDuration / resourceDuration`.
- Цена `Specification`/`Sale` умножается на выбранное `amount`; итог складывается из базовой цены услуги и цен ресурсов. Сейчас сервер возвращает в `CaseItem.priceProperties.salePrice` базовую цену услуги, а в `bookingResourceList[].salePrice` — цену единицы ресурса, поэтому пример сверяет эти части и отдельно вычисляет итог.
- `service.orderQuote` ограничивает всю услугу. `resource.amountProperties.totalAmount` ограничивает только конкретный ресурс `Rent`. Эти ограничения применяются одновременно.
- `DateTime` хранит точный интервал; при `Date` сервер применяет дневную точность.

## Локальные ошибки Builders

Проверки `ServiceBuilder` выполняются локально. Отклонённая конфигурация — `TorrowSdkError` `InvalidInput`
 с одним замечанием в `problems`: нарушение правил услуги — `code` из `ServiceConfigurationViolationCode`
и `path` — поле услуги (та же ошибка, что у `services.create`), неверный аргумент метода —
`ServiceBuilderErrorCode.InvalidConfiguration`. Неверная связь в `ResourceBuilder` — `InvalidInput` с
`ResourceBuilderErrorCode.InvalidServiceLink` (или `InvalidArgument`). Оба Builder не отправляют HTTP-запросов.

## Оплата услуги

`ServiceBuilder.addResourceStep` принимает только `Specification`, `Rent` и `Sale`. Оплату добавляет `ServiceBuilder.addPayment` (группа оплаты `usageType: Payment` и шаг оплаты последним); у существующей услуги — `services.setPaymentResources(serviceId, resourceIds)`, а `[]` отключает оплату (удаляет группу и шаг оплаты). `setPaymentResources` добавляет шаг оплаты так же, как приложение, — и услуге `Appeal` без других шагов; только группу получает услуга без шагов и без `sessionDurationProperties` (`RegisterForSession` приложения). Группа оплаты не бывает пустой, поэтому способ оплаты создаётся **до** услуги. `resourceIdList` группы оплаты задаётся явно этими методами — сервер не собирает его из связей ресурсов.

Несогласованную конфигурацию (шаг оплаты без группы, пустая группа, две группы, шаг оплаты не последний, нет обязательного контакта клиента у услуги с системой лояльности — F4′) `ServiceBuilder.build()`, `services.create` / `patch` / `setPaymentResources` отклоняют одной и той же ошибкой `TorrowSdkError` `InvalidInput` (`detail.domain: ServiceConfiguration`, `problems[0]`: `code` — правило, `path` — поле услуги) до HTTP; `services.update` проверяет только базовые правила B1–B4 и `name` требований не `null`. Шаг оплаты всегда последний (P5): builder отклоняет явный `stepOrder` за шагом оплаты сразу в `addResourceStep` / `addTimeStep` и не переставляет шаги молча (`ServiceBuilder.from(service)` с нарушенным порядком → отказ `build()`); порядок исправляет `setPaymentResources` с текущими способами — шаг оплаты получает `stepOrder` = максимум + 1, номера остальных шагов не меняются. Отказ провайдера при записи (`services.createOrder`, `bookings.create`) приходит как `TorrowSdkError` с `PaymentProviderErrorDetail` (`reason`: `ProviderMisconfigured` — исправляет владелец, `CustomerDataRequired` — нужен контакт клиента, `ProviderRejected`, `ProviderUnavailable`, `PaymentResourceRequired` — не выбран способ оплаты; `providerCode` при наличии). Создан ли заказ, говорит effect `CreateOrder` (`error.getEffectState(PaymentProviderEffectStep.CreateOrder)`): `NotApplied` — заказа нет (сервер подтвердил откат заказа или отказал до записи, как при `PaymentResourceRequired`), `Unknown` — сервер не подтвердил удаление заказа, проверьте заказы пользователя до повтора.

Мастер записи (`bookings.*`) решает об оплате по группе, как приложение: если у услуги есть группа оплаты, а шага оплаты нет (сохранённая услуга без шагов, например `Appeal`; услугу без `sessionDurationProperties` — запись на сеанс — мастер не ведёт: `Blocked` / `RegisterForSession`), `bookings.next` сам добавляет шаг Payment последним и спрашивает способ оплаты до шага Consumer и `ReadyToCreate`. `bookings.create` у услуги с группой оплаты без выбранного `paymentResourceId` отказывает до HTTP: `TorrowSdkError` `InvalidInput`, `PaymentProviderErrorDetail` `PaymentResourceRequired`, `request: NotStarted`. Node: **`booking/via-wizard/appeal-payment-group.ts`**.

1. Создайте `ResourceItem` с `usageType: Payment` и `paymentProperties` в профиле **до** услуги.
2. Задайте в `participateFieldRequirements` поля клиента с непустыми подписями `name`. Сервер берёт контакт для чека только из полей участника; услуга с оплатой может его не требовать — тогда email для чека запрашивает мастер записи `bookings.*`. Обязательный телефон или email (`MainPhone`, `VerifiedMainPhone`, `MainEmail` или `VerifiedMainEmail` с `RequiredField`) нужен только услуге с системой лояльности; имя не обязательно. SDK требования сам не добавляет. Поле, которое не нужно спрашивать, в список не включают: обязательность — только `OptionalField` или `RequiredField` (иную сервер отклоняет, HTTP 400 `CANNOT_HAVE_VALUE`).
3. Соберите услугу через `ServiceBuilder` с `addPayment({ resourceIds: [...] })` и создайте её; контакт владельца сохраните через `services.updateSolutionData(serviceId, { homeItemIds: [...] })` — `solutionData` не входит в write-body обычного `services.create`.
4. Передайте выбранный способ оплаты в `CreateOrderReq.resourceList`, а email или телефон клиента — в `checkInProperties[].contactInformation` (`services.createOrder` этого не проверяет; мастер записи `bookings.*` требует контакт сам).

Ответ `createOrder` может содержать `consumerSecurityToken`. Сервер сразу создаёт [билет](../../packages/sdk-client/GLOSSARY.md) (ресурс `usageType: Ticket`) участнику-потребителю; билет принадлежит участнику, а не заказу, поэтому место чтения зависит от того, кто читает:

| Кто читает | Где билет |
| --- | --- |
| Покупатель (своей сессией) | `cases.get(orderId)` → `personalInfo.ticketResource` (`getTicketPaymentUrl`) |
| Гость | `cases.get(orderId, { securityToken: OrderResp.consumerSecurityToken, caseParticipantId? })` → `personalInfo.ticketResource` (`getTicketPaymentUrl`) |
| Владелец услуги / регистратор | участник-потребитель в `GET /cases/{id}/caseparticipants` → `ticketResource`: `cases.getConsumerTicket(orderId)` (`state`, `paymentUrl`) |

У владельца `personalInfo.ticketResource` пуст: сервер строит `personalInfo` из участия того, кто читает, а владелец — не потребитель. Для способа `Cash` билет есть (`state: Waiting`), но ссылка оплаты пустая; в среде без провайдера ссылка тоже может отсутствовать — это не означает реального списания.

Пример с оплатой выводит только признак наличия URL, а не сам URL: ссылка может содержать секретные параметры. Реальный платёж, подтверждение провайдера и списание денег находятся за границей примера.

## Рецепты

| Задача | Тип / квота | Группы и количество | Шаги | Длительность и цена | Оплата | Пример |
| --- | --- | --- | --- | --- | --- | --- |
| Заявка на ремонт | `Appeal`; без квоты | нет | нет | время и цена ресурсов не рассчитываются | нет | [appeal-via-order-api.ts](../../examples/node/booking/via-order-api/appeal.ts) |
| Персональный мастер | `RegisterOnTime`; `orderQuote: 1` | `Specification`, одна позиция | вид → время | база + длительность/цена вида | нет | [personal-master-via-order-api.ts](../../examples/node/booking/via-order-api/personal-master.ts) |
| Салон с мастерами | `RegisterOnTime`; без общей квоты | `Specification`; два `Rent`, у каждого `totalAmount: 1` | вид → мастер → время | база + вид; занятость выбранного мастера | нет | [salon-via-order-api.ts](../../examples/node/booking/via-order-api/salon.ts) |
| Экскурсия на дату | `RegisterOnTime` + `Date` | нет | дата | длительность дня; UI `selectDateBegin` | нет | [excursion-date-via-order-api.ts](../../examples/node/booking/via-order-api/excursion-date.ts) |
| Экскурсия на время | `RegisterOnTime` + `DateTime` | нет | дата и время | фиксированные два часа; UI `selectTimeBegin` | нет | [excursion-datetime-via-order-api.ts](../../examples/node/booking/via-order-api/excursion-datetime.ts) |
| Выезд специалиста | `OrderOnTime`; без общей квоты | `Specification` + `Rent(1)` | работа → время → специалист | база + работа; ручное состояние | нет | [electrician-via-order-api.ts](../../examples/node/booking/via-order-api/electrician.ts) |
| Магазин с доставкой | `OrderOnTime`; без общей квоты | `Sale`, `maxResources: 5`, `maxTotalAmount: 10`; количества 1 и 2 | товары → время | база + длительности × количество; сумма цен позиций | нет | [goods-via-order-api.ts](../../examples/node/booking/via-order-api/goods.ts) |
| Посуточный коттедж | `Rent` + `Date`; без общей квоты | `Rent`, `totalAmount: 1` | коттедж → даты | три календарных дня; суточный тариф | нет | [rent-cottage-via-order-api.ts](../../examples/node/booking/via-order-api/rent-cottage.ts) |
| Почасовой офис | `Rent` + `DateTime`; без общей квоты | `Rent`, `totalAmount: 1` | помещение → интервал | точные 90 минут; пропорциональная цена | нет | [rent-office-via-order-api.ts](../../examples/node/booking/via-order-api/rent-office.ts) |
| Автоматическая аренда | `AutoRent`; без общей квоты | `Rent`, `totalAmount: 1` | интервал → место | заданный интервал; автоматическое состояние | нет | [auto-rent-coworking-via-order-api.ts](../../examples/node/booking/via-order-api/auto-rent-coworking.ts) |
| Помещение с оборудованием | `Rent`; без общей квоты | два `Rent(1)`; оборудование с `usageCondition: Additional` | помещение → оборудование → интервал | заданный интервал; цена оборудования | нет | [rent-office-equipment-via-order-api.ts](../../examples/node/booking/via-order-api/rent-office-equipment.ts) |
| Платная запись | `RegisterOnTime`; без общей квоты | `Specification`, `Rent(1)`, `Payment` | вид → мастер → время → оплата | база + вид | `Cash`, без списания | [salon-payment-via-order-api.ts](../../examples/node/booking/via-order-api/salon-payment.ts) |

## Проверка настройки

Каждый исполняемый пример обязан:

1. создать услугу и ресурсы через публичные пакетные entrypoints;
2. пройти шаги в сохранённом `stepOrder`;
3. получить доступность через `getServiceResources`/`getCheckInSchedule`;
4. создать заказ без успешных «пропусков» и прочитать его через `client.cases.get`;
5. проверить связь с услугой, выбранные ресурсы, их количества, временной интервал, вычисленную длительность и доступные серверные составляющие цены;
6. проверить конфликт пересекающихся заказов там, где он является целью сценария;
7. удалить заказ, ресурсы и услугу в `finally`.

Для проверки остатков используйте `getServiceResourcesWithDetalization`: сравнивайте `guaranteedResourcesQuantity` до заказа, после заказа и после отмены. Для `Rent` дополнительно повторите запрос доступности на том же интервале; для `Sale` проверяйте списание каждого `amount`. Удаление тестовых сущностей не заменяет эту проверку бизнес-поведения.

При обработке отказа `createOrder` используйте `getServiceOrderConflictReason` или `isServiceOrderConflictError`. Известный конфликт определяется по `TorrowSdkError.http.apiErrorName`, а не по диапазону HTTP-статуса; неизвестный 4xx/5xx должен оставаться ошибкой приложения. Известный конфликт несёт effect `CreateOrder: NotApplied` (`error.getEffectState(PaymentProviderEffectStep.CreateOrder)`): сервер отказывает до первой записи, заказ не создан.

Проверка типов не заменяет живой прогон. В отчёте перечисляйте отдельно успешно созданные заказы, сценарии без live-запуска и ограничения тестовой среды.
