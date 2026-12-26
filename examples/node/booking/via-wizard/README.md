# Запись через booking wizard (`client.bookings`)

Самодостаточные Node-сценарии на общем `DemoServiceSpec` / `DemoBookingPlan`:
`createDemoService` → `bookViaWizard` (или ручной `start` для init-gate / guest).

Те же бизнес-сценарии, что в [`../via-order-api/`](../via-order-api/) — другой канал записи.
Auth — через `openExampleAuthSession` (`examples/.torrow-session.json` / `TORROW_TOKEN_FILE`).

## Запуск

Из корня репозитория, например:

```powershell
npx tsx --env-file=.env examples/node/booking/via-wizard/salon.ts
```

## Каталог (пара к via-order-api)

| Файл | Сценарий |
| --- | --- |
| [`appeal.ts`](appeal.ts) | Appeal, пустой plan |
| [`salon.ts`](salon.ts) | Салон: overlap, alt→ivan, quota, availability |
| [`personal-master.ts`](personal-master.ts) | `orderQuote: 1`, overlap, availability |
| [`electrician.ts`](electrician.ts) | OrderOnTime, overlap |
| [`excursion-date.ts`](excursion-date.ts) | RegisterOnTime + Date |
| [`excursion-datetime.ts`](excursion-datetime.ts) | RegisterOnTime + DateTime |
| [`rent-cottage.ts`](rent-cottage.ts) | Rent + Date, `{ intervalDays: 3 }` |
| [`rent-office.ts`](rent-office.ts) | Rent + DateTime, `{ intervalMinutes: 90 }`; `detail.rangeLimits` шага Time совпадает с `bookingTimeRangeLimits(service)` |
| [`auto-rent-coworking.ts`](auto-rent-coworking.ts) | AutoRent, `{ intervalMinutes: 120 }` |
| [`goods.ts`](goods.ts) | Sale quantity до/после/после cancel |
| [`register-on-booking.ts`](register-on-booking.ts) | Гость → `AuthRequired` (подтверждаемый email) → `loginWithOtp({ account: step.detail.account })` + `onRegistrationRequired` (`PersonalByServiceRegistration`) → запись → очистка с `session.deleteUser`; нужен `TORROW_IMAP_*` |
| [`register-on-booking-wizard.ts`](register-on-booking-wizard.ts) | То же без колбэков: гость → `AuthRequired` → мастер входа с `step.detail.account` → шаг `Registration` → `openSession` → запись → очистка мастерами входа и удаления; нужен `TORROW_IMAP_*` |
| [`rent-office-equipment.ts`](rent-office-equipment.ts) | Две Rent-группы, overlap |
| [`salon-payment.ts`](salon-payment.ts) | Payment + cash |
| [`appeal-payment-group.ts`](appeal-payment-group.ts) | Appeal без шагов → `services.setPaymentResources` (группа и шаг оплаты) → шаг Payment мастера → отказ `bookings.create` без способа до HTTP (`PaymentResourceRequired`) → Cash → заказ |
| [`salon-payment-tinkoff.ts`](salon-payment-tinkoff.ts) | Payment + Tinkoff, **намеренно невалидный** терминал (ожидаемый отказ): `bookings.create` → сервер `PAYMENT_PROVIDER_MISCONFIGURED` (409) → `PaymentProvider` / `ProviderMisconfigured` / `501` / `Tinkoff`, заказа нет; клиент без email и телефона → отказ SDK `InvalidInput` до HTTP |

## Дополнительно (только wizard)

| Файл | Сценарий |
| --- | --- |
| [`init-gate-blocked.ts`](init-gate-blocked.ts) | Обязательная скрытая группа без AutoChoice и без ресурса → Blocked с группой |
| [`start-with-presets.ts`](start-with-presets.ts) | Старт с заданными данными: хост уже знает мастера и данные клиента → `start({ resourceGroups, consumerFields })` → первый шаг сразу время (группа «Мастер» закреплена, `selection.presetResourceGroupIds`) → ответ на закреплённую группу — `InvalidInput` → слот → шаг Consumer пропущен (все поля заданы) → `ReadyToCreate` → заказ: владелец видит мастера и поля клиента из `start` → очистка. Без `_shared` сценария: услуга — `ServiceBuilder`, мастера — `ResourceBuilder` |
| [`booking-link.ts`](booking-link.ts) | Ссылка на запись: своя услуга со скрытой обязательной группой «Филиал» без автовыбора и скрытым обязательным полем `*Код партнёра` → ссылка литералом, разбор `URL` (`createOrderResourceParams=группа_ресурс_количество`, `prefilledFields=подпись_значение`), поле ссылки — по подписи требования без `*` → гость: данные ссылки сразу в `start({ resourceGroups, consumerFields })` (группа закреплена, скрытое поле уже заполнено) → гость: старт без ссылки — `Blocked` / `InvalidHiddenStep` с группой, ответ ресурсом из ссылки, форма только из строк без `isHidden`, скрытое поле перед `create` ответом Consumer → владелец видит филиал и код партнёра в обоих заказах → ссылка без поля: `create` — `ConsumerDataInsufficient`, `problems[]` (`BookingConsumerDataProblem`) с типом и подписью поля → очистка. Детали правил (закрепление, источник `Preset`, порядок проверок) — в unit-тестах SDK. Без `_shared` сценария: услуга — `ServiceBuilder`, ресурсы — `ResourceBuilder` |
| [`auto-choice-resource.ts`](auto-choice-resource.ts) | Видимый шаг автовыбора и группа поздней привязки (`bookingProperties`) приходят с `anyResourceAllowed: true` → `isAnyResourceAllowed` → запись с `{ any: true }` → запись с конкретным мастером → состав заказов → отмена и очистка |
| [`reschedule.ts`](reschedule.ts) | Перенос с контролем занятости: заказчик (второй пользователь), гость и администратор → `detail.rescheduleAllowed` → занятый слот, время вне сетки, другая длительность — отказы мастера до записи (`SlotUnavailable`, `OrderDurationChange`), у администратора тоже → прямой `services.updateOrderInfo` на занятое время — `Conflict` сервера → свободный слот — перенос у всех → запрет настройкой `disableUpdateOrderTimeBeforeMinutes` (`RescheduleNotAllowed` без полного права, администратор переносит) |
| [`change-resources.ts`](change-resources.ts) | Смена ресурсов созданного заказа, как «Изменить» на «Деталях заказа»: `detail.resourcesChangeAllowed` = операция `UpdateOrder` в правах на заказ (заказчик, гость, администратор) → без права — `ResourcesChangeNotAllowed` до записи → кандидаты `listResources` по заказу содержат его ресурс → смена на свободный ресурс → смена на ресурс, занятый другим заказом, — `ResourceUnavailable` до записи → перенос со сменой ресурса: `listSlots` с `resourceGroups` находит время, где Анна занята, а Иван свободен, → без права — `ResourcesChangeNotAllowed`, администратор переносит `changeOrder({ timePeriod, resourceGroups })` одной записью |
| [`guest-payment.ts`](guest-payment.ts) | Гость без входа платит за заказ: `create` отдаёт токен и участника (`consumerSecurityToken`, `consumerCaseParticipantId`), `next` — `PaymentRequired` со ссылкой оплаты (билет — по участнику гостя с токеном, как в приложении); `buildOrderOpenUrl` — ссылка открытия заказа для клиента; позже по данным ссылки `bookings.getOrder` снова даёт ссылку оплаты и признак отмены (`detail.cancelScope`: `wholeOrder` — гость единственный клиент своего заказа), а его `session` годится для `cancel`; без токена участник недоступен (`AccessDenied`); гость отменяет заказ целиком (`bookings.cancel`) — заказ `Canceled`. Способ оплаты `CustomLink` |
| [`customer-change-resources.ts`](customer-change-resources.ts) | Смена ресурсов заказчиком сейчас невозможна: у заказчика нет `UpdateOrder` → `resourcesChangeAllowed: false` и `ResourcesChangeNotAllowed`; у гостя тоже нет `UpdateOrder`; прямой `services.updateOrder` заказчика — `AccessDenied`; токен владельца с `UpdateOrder`: мастер отправляет запрос (роль и Bearer SDK не проверяет), гостю сервер отвечает 401 (`AuthenticationRequired`), заказчику с Bearer — 200 без применения состава (исключение сервера по роли) |
| [`reschedule-deadline-tag.ts`](reschedule-deadline-tag.ts) | Запрет переноса `disableUpdateOrderTimeBeforeMinutes`: заказчику — `RescheduleNotAllowed`, администратор переносит; сервер настройку не проверяет (прямой `updateOrderInfo` проходит); имя настройки в теге — без учёта регистра (`<N>:disableupdateordertime`); тег `<N>abc:…` в обход SDK — SDK его не принимает (`problems`), перенос разрешён, приложение Torrow запретило бы |
| [`cancel-deadline.ts`](cancel-deadline.ts) | Срок отмены и отказ по сроку: своя услуга и мастер, срок отмены — настройка `disableCancelMyParticipationBeforeMinutes` = 2 суток (`services.create({ behaviorSettings })`, тег `2880:DisableCancelMyParticipation`) → гость записывается на завтра (запись открыта, срок отмены уже прошёл) → деталь шага после создания: `cancelScope: notAllowed` и срок `cancelDeadline` = начало − 2 суток → `bookings.cancel` гостя — отказ сервера `InvalidState` / `CancelNotAllowed`, `request: Started`, `serverError.name` `CASE_CANCELLATION_DEADLINE_PASSED` (311319), effect `CancelOrder: NotApplied` (`getEffectState`; гость — единственный клиент, путь — заказ целиком), момент в отказе (`serverError.parameters.date_time`) равен `cancelDeadline`, заказ не изменён → по ссылке гостя (`buildOrderOpenUrl`) `bookings.getOrder` даёт тот же срок → тег в нижнем регистре (`2880:disablecancelmyparticipation`, записан через `raw`: SDK пишет каноническое имя, а `addTags` / `updateTags` теги настроек отклоняют) — тот же итог → срок снят (`updateBehaviorSettings`) — `cancelScope: wholeOrder`, срок — начало записи («Отменить можно до …») → окно закрытия: владелец после записи ставит заказу `registrationClose` = 2 суток (`cases.patch`) — снова `CancelNotAllowed`, `serverError.name` `CASE_REGISTRATION_HAS_ALREADY_FINISHED` (311277) → владелец услуги отменяет заказ без сроков (`cases.cancelCase`) → очистка. Без `_shared` сценария: услуга — `ServiceBuilder`, мастер — `ResourceBuilder` |
| [`my-bookings.ts`](my-bookings.ts) | «Мои записи» гостя без входа: своя услуга со сроком отмены за час и мастер → гость записывается дважды, хост хранит только ссылки на заказы (`BookingGetOrderInput`: id заказа и услуги, токен, участник) → позже новый клиент без сессии мастера читает каждый заказ `bookings.getOrder`, услугу кэширует сам и передаёт снимком (`options.service`): на два заказа — одно чтение услуги и по одному чтению заказа (число запросов проверяют модульные тесты SDK) → подпись статуса записи по `detail.orderStatus` («Подтверждена»; тексты — хоста) и «Отменить можно до …» по `detail.cancelScope` и `detail.cancelDeadline` → гость отменяет первую запись сессией из `getOrder` (`bookings.cancel`) → «Мои записи»: отменённая — «Отменена» (`OrderStatus.Canceled`) без кнопки отмены, вторая без изменений → очистка. Без `_shared` сценария |
| [`optional-group-skip.ts`](optional-group-skip.ts) | Необязательная группа: пропуск `{ resources: [] }` → `skippedResourceGroupIds` → выбор ресурса снимает отметку → заказ без строк группы → администратор добавляет группу в заказ и снова пропускает (`changeOrder` с `resourceGroups`) |
| [`salon-reschedule.ts`](salon-reschedule.ts) | bookViaWizard → свободный слот `listSlots` по сессии с заказом → `changeOrder({ timePeriod })` |
| [`salon-reminders.ts`](salon-reminders.ts) | Клиент (второй пользователь, `TORROW_PEER_*`) — `bookings.create(session, { reminders })`: личное напоминание «за 30 минут» → `changeOrder` на свободный слот → `reminderRestore` (напоминание сдвинуто вместе с записью) |
| [`guest-estimate.ts`](guest-estimate.ts) | Гость `estimatePrice` (**без** `bookViaWizard`) |
| [`price-from.ts`](price-from.ts) | «Цена от» кандидатов шага Resource до выбора времени: свои услуга и мастера с тарифами («умолч. 700, утро 300» и «только вечер 300 + надбавка 15») → `listResources` → `resourceMinimumPrice` у каждой строки с длительностью услуги и количеством строки, как превью в приложении Torrow («от 300» — два тарифа, `hasSeveralTariffs`; «315» — один) → выбор Анны → `estimatePrice` без времени (тариф по умолчанию 700, `PreliminaryMinimum`) → слот 12:00 UTC → `estimatePrice` 700 `Complete`; заказ не создаётся, услуга и мастера удаляются. Без `_shared` сценария: услуга — `ServiceBuilder`, мастера — `ResourceBuilder` |
| [`loyalty-transactions.ts`](loyalty-transactions.ts) | «Будет начислено» рядом с ценой: своя программа лояльности, услуга аренды и ресурсы с операциями программы (переговорная — 500 ₽ и +10 баллов за час, кофе — 100 ₽ и +5 баллов за штуку) → мастер: переговорная × 1, кофе × 2 строками `listResources`, время 2 ч → `estimatePrice` (1200, `Complete`) → `bookingLoyaltyTransactions` по снимкам `session.resourcesById`, количествам `session.selection.resources` и `session.selection.timePeriod` (+30 баллов одного продукта); заказ не создаётся, ресурсы, услуга и программа удаляются. По снимкам ресурсов без мастера — [`item-loyalty-systems/loyalty-systems-booking-transactions.ts`](../../item-loyalty-systems/loyalty-systems-booking-transactions.ts) |
| [`admin-without-crm.ts`](admin-without-crm.ts) | Владелец, услуга без CRM: без шага Consumer до `ReadyToCreate`; `listLoyaltyCards` / смена карты → `LoyaltyCardsUnavailable` |
| [`admin-with-crm.ts`](admin-with-crm.ts) | Владелец, услуга с CRM: шаг Consumer (`loyaltyCardsAvailable: true`) → `listLoyaltyCards` → `choice.loyaltyCardId` → заказ с картой |

## Свободные функции мастера

Правила записи по уже прочитанным данным — функции основного входа `@torrow/sdk-client` без HTTP; в `client.bookings`
их нет. JSDoc каждого метода `bookings` называет связанные функции, полная таблица — [capability-map «Мастер
записи»](../../../../docs/agents/capability-map.md#мастер-записи-clientbookings).

| Функция | Что отвечает | Пример |
| --- | --- | --- |
| `orderActions(service, order)` | Что можно сделать с заказом или событием: права, срок отмены `cancelDeadline`, окно регистрации (те же поля — `detail` у `getOrder` и шагов после `create`) | [`cancel-deadline.ts`](cancel-deadline.ts), [`my-bookings.ts`](my-bookings.ts), [`event-guest-check-in.ts`](../../item-cases/event-guest-check-in.ts) |
| `resourceMinimumPrice(view, …)` | «Цена от» кандидата `listResources` до выбора времени | [`price-from.ts`](price-from.ts) |
| `serviceMinimumPrice(service, …)` | «Цена от» услуги до выбора времени | — (тот же расчёт, что у `resourceMinimumPrice`; цена услуги в записи — `estimatePrice`, `servicePrice`) |
| `defaultResourceAmount(view)` | Количество ресурса по умолчанию | [`price-from.ts`](price-from.ts) |
| `resourceGroupLimits(group)` | Сколько ресурсов группы выбирает клиент; `minResources` 0 — группу можно пропустить | — (те же значения — `detail.minResources` / `maxResources` шага `Resource`, [`optional-group-skip.ts`](optional-group-skip.ts)) |
| `bookingTimeRangeLimits(service)` | Пределы длины интервала для текущего пользователя («от 1 ч до 3 ч»); `undefined` — длину не выбирают | [`rent-office.ts`](rent-office.ts), [`via-order-api/rent-office.ts`](../via-order-api/rent-office.ts) |
| `isAnyResourceAllowed(service, resourceGroupId)` | Можно ли ответить «любой ресурс» | [`auto-choice-resource.ts`](auto-choice-resource.ts) |
| `bookingLoyaltyTransactions(resources, …)` | «Будет начислено» по программам лояльности | [`loyalty-transactions.ts`](loyalty-transactions.ts) |
| `bookingAvailabilityTime(timePeriod)` | Занятость клиента, которую `create` передаст в заказ | — |
| `getServiceOrderConflictReason(error)` | Причина отказа `create` (время, ресурс, количество) | [`server-error-booking-conflict.ts`](../../errors/server-error-booking-conflict.ts) |
| `buildOrderOpenUrl(…)` | Ссылка, по которой клиент открывает заказ (гостю — с токеном) | [`guest-payment.ts`](guest-payment.ts), [`cancel-deadline.ts`](cancel-deadline.ts) |

Helpers:

- [`../../_shared/demo-service.ts`](../../_shared/demo-service.ts) — create / delete / resolveDemoProfileId
- [`../../_shared/demo-service-specs/`](../../_shared/demo-service-specs/) — общие spec/plan
- [`../../_shared/book-via-wizard.ts`](../../_shared/book-via-wizard.ts) — plan → ReadyToCreate → `bookings.create`; `advanceViaWizardToCreate` — только до ReadyToCreate (create и проверку исхода делает пример); сессия между вызовами проходит через JSON, как у хоста без состояния (агент)
- Verify overlap / sale / availability — из [`../../_shared/book-via-order-api.ts`](../../_shared/book-via-order-api.ts) (канал-агностичны)
