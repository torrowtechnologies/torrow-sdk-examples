# Карта намерений → API SDK

Сценарии для людей и **ИИ-агентов**: какой метод **`TorrowClient`** вызвать под типичное намерение и в каком порядке. **Полная таблица «метод → маршрут → назначение» генерируется из типов: [sdk-methods.md](sdk-methods.md)** — здесь только намерения, связи шагов и оговорки, которых нет в JSDoc. Понятия — [concepts.md](../concepts.md); ошибки — [guides/errors.md](../guides/errors.md); контракты элементов — [guides/items.md](../guides/items.md). Детали полей — типы и JSDoc пакета (`index.d.ts`), справочники полей — **`@torrow/sdk-docs`**. Полный список методов с параметрами и результатом в JSON Schema (для определений инструментов MCP) — каталог операций **`sdkOperationCatalog`** (`@torrow/sdk-docs`).

Нейминг типов: для кода приложений и примеров использовать публичные типы SDK без `Dto` (`*Item`, `*Req`, `*Resp`). OpenAPI-алиасы `*Dto`, `paths`, `components` — только вход `@torrow/sdk-client/openapi` (для `client.raw`).

Входы пакета: клиент, модели и все enum — `@torrow/sdk-client`; `ServiceBuilder`, `ResourceBuilder`, `CaseActionPresets`, `Schedules`, повторы (`recurrence*`) и `expandRecurringTimetableCases` — `@torrow/sdk-client/builders`.

**Порядок шагов** (мастер записи → заказ → оплата и др.) — раздел **«Взаимозависимости намерений»** ниже.

Пути **`examples/node/**/*.ts`** — от корня репозитория.

## Интеграции услуг

`Service.integrationIds` содержит ссылки на отдельные конфигурации. Читайте их через
`client.integrations.list({ integrationIds })`, сужайте публичным `isWebHookIntegration`:
`integrationParameters.url` — адрес отправки, `integrationEvents` — события с RID.
`IntegrationType` и `CaseEventType` дают именованные wire-значения.
Draft: `WebHookIntegrationForCreateOrUpdate`, `ExternalCalendarIntegrationForCreateOrUpdate`,
`VideoTelephonyIntegrationForCreateOrUpdate` не требуют integrationType/discriminator.
`create/update` определяют ветвь по собственному ключу parameters: `url`, `externalCalendars`
или `videoTelephony` и добавляют обе канонические метки в копию DTO. Смешанные/неполные
параметры дают безопасный `InvalidInput` до HTTP; явные метки не заменяют параметры.
Результат — соответствующая полная модель (`WebHookIntegration`, `ExternalCalendarIntegration`,
`VideoTelephonyIntegration`); guards: `isWebHookIntegration`, `isExternalCalendarIntegration`,
`isVideoTelephonyIntegration`. Календарь содержит массив `{ externalAuthId }`, видео — объект
`{ externalAuthId }`; авторизация читается/создаётся через `client.externalConnections`.
`UnknownInegrationActionType` — только read/raw, не четвёртый вид записи.
прочитанный полный снимок также принимается update. Создание: `client.integrations.create(body)`; привязка:
`client.services.updateIntegrations(serviceId, integrationIds)`. Полное обновление:
свежий снимок → spread с изменёнными полями → `integrations.update(body, { checkVersion: true })`;
положительная `meta.version` обязательна для осмысленного CAS. Соседние параметры и RID сохраняйте.
SDK самостоятельно не выполняет readback и retry. URL может содержать секреты; не выводите его.
Самодостаточные сценарии: `examples/node/integration/README.md`; календарный и видео CRUD
создают свои pending ExternalAuth Google/Zoom, но не завершают OAuth и не запускают события.

## Отказ в доступе

Обработка отказов чтения/записи (категория `AccessDenied` при любом HTTP-статусе; причина — `ApiErrorName.NoRightsToElements`) и успешной карточки с `personalInfo.itemContentType: NoRights` — **[docs/guides/item-access-errors.md](../guides/item-access-errors.md)**; runnable-примеры — **`examples/node/errors/`**. Для показа полученного содержимого GET заметки проверяйте `itemContentType === Full`, для действий — соответствующее значение `operationList` (`UpdateItem`, `RequestAccessToItem` и т.д.). `NoRights` не гарантирует отсутствия `ReadItem`: поля формируются отдельно. HTTP-отказ распознаётся по `TorrowSdkError.category`, причина уточняется по `http.apiErrorName`; ответ сервера (текст `message`, исходное `name`, `parameters`) — в `TorrowSdkError.serverError`, пример — **`examples/node/errors/server-error-booking-conflict.ts`**; отказ в правах не запускает OTP или автоматическую смену области поиска. Запрос доступа — отдельный `requestAccess` после действия пользователя, затем решение владельца.

Описания общего item-HTTP для MCP: **`TorrowItemCoreFacadeSdkMethods`** (Core), **`TorrowItemFacadeSdkMethods`** (Base: контакты, события, заметки, услуги, …); **`Loyalty*SdkMethods`** — spread от Core + доменное. Файлов элемента в этих каталогах нет: их описывают **`*StorageFacetSdkMethods`** и **`*PrepareAndUploadFilesSdkMethods`**, см. «Аватар элемента» ниже.

## Лимит элементов тарифа

`create` элемента и `saveToMindMap` отказывают категорией `InvalidState` с именем `ApiErrorName.MaxNumberOfPersonalItems`, когда у пользователя столько элементов этого типа, сколько разрешает тариф. Ничего не записано, повтор не поможет; текст для пользователя — `serverError.message`. `grantAccess` при лимите не отказывает: профили без доступа — в `failedToParticipate` успешного ответа. Код — **[docs/guides/errors.md](../guides/errors.md#лимит-элементов-тарифа)**.

## Аутентификация и токены (Auth)

Подробный флоу / сборка подсистемы: **`docs/guides/auth.md`**. Диаграммы и UI-сигналы: README [`@torrow/sdk-auth`](https://www.npmjs.com/package/@torrow/sdk-auth). Индекс примеров: **`examples/node/auth/README.md`**.

Публичные пути в OpenAPI: **`POST /api/v1/auth/token`**, **`/refresh`**, **`/revoke`**, **`/sendcode`**, **`/session`**. Удобный фасад: **`TorrowClient.auth`** — внутренний HTTP **без** `getAccessToken`, поэтому **`client.auth.refresh`** безопасен даже при настроенном Bearer на том же `TorrowClient` (рекурсии нет). Для **`/api/v1/auth/*`** при необходимости шлюза задай **`appCredentials`** в **`TorrowAuth`** или **`TorrowClientConfig.appCredentials`** (см. **`examples/node/auth/functional/login.ts`**). Низкий уровень: **`client.raw`** (`client.http` нет). Исполняемые примеры **`examples/node/**`** не задают **`baseUrl`** (нет **`TORROW_BASE_URL`**): используется дефолт SDK **`https://torrow.net`**; для стенда переопредели **`TorrowClientConfig.baseUrl`**.

**Для агентов / приложений с сессией:** пакет **`@torrow/sdk-auth`** — фасад **`TorrowAuth`** (три пути — приложение: `connect` → `loginWithOtp`; агент / MCP: `createLoginWizard`; бэкенд: `fromTokens` с хранилищем по ключу пользователя или `new TorrowClient({ getAccessToken | apiKey })`; см. **`docs/guides/auth.md`**) + **`TokenSession`** (storage, проактивный refresh, single-flight, **`refreshOnUnauthorized`** по умолчанию **true**, `status` / `onStatusChange` / `logout` / `clearTokens`). UI ввода кода / IMAP / stdin — снаружи (`onCodeSent` + `getCode`; deep-link — `onLink`). Сырой **`TorrowClient.auth.*`** — для одношаговых вызовов (`sendCode`) или advanced.

| Намерение | Куда в SDK | Пример / примечание |
|-----------|------------|---------------------|
| **Аутентификация пользователя** (логин: код на телефон/email → токены) | **`TorrowAuth.loginWithOtp`**: `onCodeSent` → `usedMethod`/`codeLength`; classic или Mobile ID. Низкий уровень: **`sendCode`** + **`requestToken`**. | **`functional/login.ts`**. |
| **Раздельные OTP-шаги без сессии** | **`TorrowAuth.createLoginFlow`** → `start(input, { signal })` / `complete({ challenge, code }, { signal })`; один запрос на шаг, без storage/polling/refresh/retry. Контракт — package README. | **`object/login.ts`**, **`object/login-mobile-id.ts`**. |
| **Email OTP + сессия библиотеки** (IMAP → persist) | **`TorrowAuth.loginWithOtp`**; IMAP в `getCode` | **`functional/login-email-imap.ts`** (`_shared/session-otp-email`). |
| **Выбор способа доставки кода** (SMS / Telegram Gateway / FlashCall / MTS Mobile ID) | **`preferredMethod`**, **`supportedMethods`** в **`loginWithOtp`**. Порядок `supportedMethods` имеет значение; для телефона рекомендуется `TelegramGateway` → `MtsMobileId` → `Sms`. `MtsMobileId` только если перечислен в **`supportedMethods`**. | Ответ в **`onCodeSent`**: **`usedMethod`**, **`codeLength`**, **`availableMethods`**, при Mobile ID — **`pollIntervalSeconds`**. Gateway = OTP в TG (classic); deep-link = **`loginWithLink`**. |
| **Polling MTS Mobile ID** | Внутри **`loginWithOtp`** при `usedMethod === MtsMobileId`. **`AwaitingSmsCode`** → **`getCode({ challenge })`** (`challenge.usedMethod: Sms`, `codeLength`). | **`functional/login-mobile-id.ts`**. |
| **Restore сессии / Bearer по TTL** | **`TorrowAuth.connect`** + **`FileTokenStorage`** | **`auth-connect.ts`**. |
| **Обновление токена** (без повторного ввода кода) | **`session.refresh()`** после **`connect`** / **`client.auth.refresh`** | **`auth-refresh.ts`**. |
| **401 → refresh → retry** (реактивно) | **`TorrowAuth.connect`** (по умолчанию **`refreshOnUnauthorized: true`**) | **`auth-401-refresh-retry.ts`**. Opt-out: **`false`**. **Не** вызывает OTP. |
| Выйти / отозвать refresh | **`session.logout()`** | **`auth-logout.ts`**. |
| **Страна / регион учётной записи на экране входа** | **`listAccountCountries`** (флаг, название, `+код`), **`searchAccountCountries`**, **`defaultAccountCountry(locale)`**, **`parsePhoneAccount`**, **`buildPhoneAccountName`**; `account.country` в `loginWithOtp` / `createLoginFlow`, `country` в `loginWithLink`. Регион: явный `regionStorageId` → страна → номер телефона → `70` (**`resolveAccountRegionStorageId`**); фиксируется при первом входе навсегда. | **`auth-account-countries.ts`** (без сети); browser **`spa-auth`**. |
| Отправить код входа (только SMS/email, без обмена на access) | **`client.auth.sendCode(body)`** — `type`: **`Phone` \| `Email`** | **`raw/send-code.ts`**. |
| **Telegram deep-link** (`authUrl`) → токены | **`TorrowAuth.loginWithLink`** + **`onLink(authUrl)`** | **`functional/login-with-link.ts`**. |
| Сид токенов от хоста | **`TorrowAuth.fromTokens`** | **`auth-from-tokens.ts`**. |
| Captcha в OTP `sendCode` | **`loginWithOtp({ captcha })`** | **`functional/login-captcha.ts`**. |
| Повторяемые примеры с файлом токенов | **`openExampleAuthSession`** / **`TorrowAuth.connect`** | **`examples/node/_shared/README.md`**, **`cases-create-item.ts`**. |
| **Анонимное чтение публичной услуги** | auth → `updatePublicity(PublicAvailable)` → гостевой **`new TorrowClient()`** → `get` | **`auth-anonymous-public-service.ts`**. |
| **Виджет / SPA в браузере** (CORS, proxy, OTP UI, guest payment) | `@torrow/sdk-client` + `@torrow/sdk-auth` (`LocalStorageTokenStorage`); same-origin proxy | **`examples/browser/`** : booking / guest-order / spa-auth; README — CORS/secrets. Фасады создаются лениво при первом обращении к свойству клиента. |

**401 / истёкший access:** **`@torrow/sdk-client`** сам **не** ретраит; **`@torrow/sdk-auth`** — **`refreshOnUnauthorized`** по умолчанию **true** (opt-out **`false`**). См. **`auth-401-refresh-retry.ts`** / restore в **`auth-connect.ts`**.

Структурированные описания полей и методов: **`mcpAuthFieldCatalog`** (`AuthSdkMethods`, **`AuthSdkHelpers`**, **`TokenResp`**, **`SendCodeReq/Resp`**, **`CreateAuthSessionReq/Resp`**, **`GuestAccessSecurityToken`**, …) — **`@torrow/sdk-docs`**.

## Гостевой доступ: `securityToken` (не Bearer)

Это **не** `TORROW_ACCESS_TOKEN` и **не** заголовок `Authorization`. Строка **`securityToken`** уходит в **конкретный HTTP-запрос** как **query**-параметр (или как **поле JSON-тела**, если так в OpenAPI для метода).

| Что сделать агенту / приложению | Детали |
|--------------------------------|--------|
| **Когда нужен** | Пользователь **без** (или с частичной) сессией, но сервер уже выдал **контекстный** токен для одной сущности — чаще всего **событие после `createOrder`**, чтобы вернуть гостю его **`personalInfo.ticketResource`** и данные для оплаты (билет принадлежит участнику-потребителю, а гость без токена не может доказать, что он им является). Владельцу услуги токен не нужен: он читает билет через **`cases.getConsumerTicket`**. |
| **Откуда взять** | Из ответа **`OrderResp`** после **`client.services.createOrder`**: типично **`consumerSecurityToken`** (имя поля в DTO — по актуальному Swagger; в продукте часто кладут в query при навигации на экран события). Запись на **событие** без входа — **`CheckInCaseParticipant.consumerSecurityToken`** из **`cases.caseParticipationCheckIn`**: только при записи без пользователя ровно одного потребителя, у его участия; иначе `null`. |
| **Значимые действия — только с токеном на объект** | Без пользователя (без `Authorization` или с JWT аккаунта без пользователя) отмена участия, отмена заказа, подтверждение участия и изменение времени заказа — **`cases.cancelCaseParticipation`** (токен в теле), **`cases.cancelCase`**, **`cases.confirmCaseParticipantParticipation`**, **`services.updateOrderInfo`** (токен в теле), а значит и **`bookings.cancel`** / **`bookings.changeOrder`** — сервер выполняет только с `securityToken`, **выданным на этот заказ или событие**. Токен другого заказа прав не даёт; без подходящего токена — **`AccessDenied`** до изменений, а в `personalInfo.operationList` этих операций нет. SDK право до запроса не проверяет. Токен `generateSecurityToken` только на просмотр не переносит и не отменяет: операция — в `operationTypeList`. **Гость вошёл после записи** — `bookings.*` той же сессией через клиент без `getAccessToken` ([participation.md](../guides/participation.md), §5). |
| **Гость события** | Без входа: запись — `cases.caseParticipationCheckIn` только по контактным данным, где организатор разрешил запись без входа (`checkinPermission.userAccessLevel: UserAccessLevel.Unauthenticated`); `registrarProfileId`, у участника `profileId`, `loyaltyCardId`, `subscriptionId`, `caseParticipantId` или тип не `Consumer` — `AccessDenied`. С токеном записи — чтение `cases.get(caseId, { securityToken, caseParticipantId })`, отмена `cases.cancelCaseParticipation` (`consumerIdList: [caseParticipantId]`, `securityToken` в теле; окно закрытия — 311277, тег запрета отмены — 311319 только у события с Услугой), подтверждение `cases.confirmCaseParticipantParticipation`. Токен не привязан к участию (риск S-9): отправляй только `id` участия самого гостя. Ссылка гостю — **`buildOrderOpenUrl`** (страница события та же, что у заказа). **`item-cases/event-guest-check-in.ts`**. |
| **Файлы контакта по токену** | `contacts.storage` `image/puturl` / `photo/puturl` с `securityToken` — только если у владельца токена есть право на изменение контакта; на ещё не созданный контакт — только со входом (пользователь или JWT аккаунта без пользователя). Подробно — раздел «Аватар элемента». |
| **Как в SDK** | **`TorrowClientConfig` не содержит `securityToken`**. Передавай **`securityToken`** только в **опциях** вызова метода фасада, где OpenAPI это допускает, например **`client.cases.get(caseId, { securityToken, caseParticipantId, … })`**. Другие домены (`calendars`, `contexts`, `contacts`, `accountingTransactions`, `loyalty*`, …) — то же правило: смотри сигнатуру метода. |
| **Тело vs query** | Для **`getReCheckInSchedule`** токен может быть **в теле** (`GetReCheckInScheduleReq.securityToken`), не в query — смотри тип тела метода. |
| **Пример в репозитории** | **`examples/browser/guest-order/`**: токен из query после booking widget. Отдельного Node-примера с искусственным `TORROW_SECURITY_TOKEN` нет: токен должен происходить из реального `OrderResp`, а не задаваться для несвязанного кейса. |

Справочник для промптов: **`mcpAuthFieldCatalog.GuestAccessSecurityToken`** (`purpose`, `notBearer`, `openApiWire`, `afterCreateOrder`, `significantActions`, `envInExamples`).

## Мастер записи (`client.bookings`)

Запись на услугу шагами: сессия мастера записи у хоста (SDK её не хранит; её можно хранить в JSON), `start` / `next` → `{ session, step }`, кандидаты — `list*`, цена — `estimatePrice`, заказ — явный `create`, оплата — повторный `next`, изменение заказа — `changeOrder`. У каждого метода последний аргумент — `BookingRequestOptions { signal? }`. Общая картина правил (порядок шагов, каскад, заданные данные, клиент записи, исход `create`) — [guides/booking-wizard.md](../guides/booking-wizard.md).

Цикл хоста — `switch (step.status)`; при `InputRequired` — ещё `switch (step.kind)`; `step.detail` сужается без приведений:

| `step.status` | `step.kind` / `step.detail` | Что делает хост |
| --- | --- | --- |
| `InputRequired` | `Resource` → `BookingResourceStepDetail`; `Time` → `BookingTimeStepDetail`; `Payment` → `BookingPaymentStepDetail`; `Consumer` → `BookingConsumerStepDetail` | Кандидаты — `list*`; ответ — `next(session, choice)` с `choice.kind` шага |
| `ReadyToCreate` | — | `create(session)`, затем `next(session)` |
| `AuthRequired` | `detail.account` | Вход этой учётной записью (`login.start({ account })` / `loginWithOtp({ account })`), затем `next(session)` |
| `PaymentRequired` | `BookingOrderDetail` | Открыть `detail.paymentUrl`, затем снова `next(session)`; при `ticketState` `Canceled` / `Error` повтор не поможет — менеджер (`managerContactId`) или `cancel` |
| `Completed` | `BookingOrderDetail` | Запись завершена или заказ снят: «Вы записаны» — только по `detail.orderStatus` |
| `Blocked` | `BookingBlockedDetail` (`reason` — `BookingWizardBlockedReason`) | `RegisterForSession` — участие в событии сеанса (`client.cases`); `InvalidHiddenStep` — ответ ресурсом группы `detail.resourceGroupId`, если он есть у хоста. **`booking-link.ts`**, **`init-gate-blocked.ts`** |

| Намерение | Метод | Оговорки и пример |
| --- | --- | --- |
| Начать запись | `client.bookings.start({ service } \| { serviceId }, { choice?, resourceGroups?, consumerFields?, timeZone?, signal? })` | Данные ссылки на запись (ресурсы групп, в том числе скрытых, и поля клиента) — при старте (закрепляются) или ответом на шаг (выбор остаётся пользователю). **`via-wizard/`**, **`booking-link.ts`** |
| Следующий шаг / оплата после заказа | `client.bookings.next(session, choice?, { signal? })` → `{ session, step, clearedStepKinds? }` | Одна группа ресурсов — один `next`. Пустую первую страницу `listResources` необязательной группы мастер сам не пропускает — хост отвечает `resources: []`. Строку «любой ресурс» покажите в сводке перед `create` («ресурс будет назначен автоматически»). Строку `listResources` передавайте снимком — без лишнего поиска |
| Предварительная цена | `client.bookings.estimatePrice(session, { now }?)` → `{ session, price }` | Не часть шага; точную цену считает сервер при `create`. **`guest-estimate.ts`**, **`price-from.ts`** |
| «Цена от» кандидата до выбора времени | `resourceMinimumPrice(view, { durationSec?, amount?, service?, loyaltyCard? }?)` → `MinimumPrice` | Как превью ресурса в приложении; не цена записи. **`price-from.ts`** |
| «Цена от» услуги до выбора времени | `serviceMinimumPrice(service, { loyaltyCard? }?)` → `MinimumPrice` | Цену услуги в записи даёт `estimatePrice` (`servicePrice`) |
| Подпись «от N ч до M ч» вне мастера | `bookingTimeRangeLimits(service)` → `BookingTimeRangeLimits | undefined` | Пределы длины для текущего пользователя по уже прочитанной услуге; `undefined` — длину не выбирают. В мастере — `detail.rangeLimits` шага `Time`. **`via-order-api/rent-office.ts`** |
| «Будет начислено» по программам лояльности | `bookingLoyaltyTransactions(resources, { service, timePeriod })` | Показывайте рядом с `estimatePrice`; подробнее — строка «Операции программ лояльности по заказу». **`loyalty-transactions.ts`** |
| Кандидаты: слоты / ресурсы / оплата / карты | `listSlots(session, query?, { caseItem?, signal? }?)` / `listResources` / `listPaymentResources` / `listLoyaltyCards` | Списки — `{ items, hasMore }`; страница может быть короче `take`. Форма слотов — по режиму шага Time (`TimeStepUiMode`); группы, чью занятость сервер не проверил, — `unverifiedResourceGroups` (рецепт — JSDoc `BookingUnverifiedResourceGroup`). Для переноса передайте заказ из `getOrder` в `options.caseItem` — окно будет точным без повторного чтения |
| Ближайшие свободные слоты | Цикл хоста: `listSlots(session, { searchPeriod })` по окнам в пределах `step.detail.horizon` | Шаг окна и глубина — политика хоста; пусто до конца горизонта — запись пока не открыта, контакт — `session.service.solutionData?.homeItemIds?.[0]`. Рецепт — ниже |
| Карта клиента и CRM услуги | Шаг Consumer: `detail.loyaltyCardsAvailable`; `listLoyaltyCards` → `next(session, { kind: Consumer, loyaltyCardId })`; администратор — `isServiceAdmin(session.service)` | Администратор услуги записывает клиента без своего профиля: **с** CRM остаётся на Consumer, пока не выберет карту или не ответит формой полей; **без** CRM — Consumer только ради полей участника; `choice.profileId` администратора — `ConsumerProfileNotAllowed`. Карта профиль клиента не меняет. Клиенту (не администратору) мастер подставляет его личную карту сам — первую карту профиля в первой системе лояльности услуги; `listLoyaltyCards` нужен, только чтобы её сменить. **`admin-without-crm.ts`**, **`admin-with-crm.ts`** |
| Клиент записи и его поля | Шаг Consumer: `detail.requirements` / `detail.draftFields` → `next(session, { kind: Consumer, consumerInformation: { fields } })`; заданные поля — `start(input, { consumerFields })` | Отвечайте строками `draftFields`; скрытые (`isHidden`) у пользователя не спрашивайте. Профиль клиента — владелец записи, его ставит мастер (`null` — профиль по умолчанию); другого человека записывают на свой профиль, а его имя и телефон — полями клиента. Услуга с ручным выпуском карт, а карты клиента нет — отказ `create` с причиной `LoyaltyCardRequired`. **`booking-link.ts`** |
| Гость и подтверждаемый контакт | `AuthRequired` → мастер входа или `loginWithOtp` с `step.detail.account` → `next` от пользователя | **`register-on-booking-wizard.ts`** (мастера), **`register-on-booking.ts`** (колбэк регистрации) |
| Гостю запись недоступна | `start` / `next` / `create` без access token → `AuthenticationRequired` | Хост предлагает вход; правило — JSDoc `next` |
| Создать заказ | `client.bookings.create(session, { reminders?, utm?, participantTimeZone?, signal? })` → `{ session, caseItem }` | Решение хоста, не внутри `next`. Цену заказа SDK с оценкой не сверяет — рецепт «Сверка цены после создания» ниже. При отказе — `error.failureAt`: `BookingFailureAt.BeforeWrite` — запрос создания не отправлялся; иначе `error.getEffectState(PaymentProviderEffectStep.CreateOrder)`: `Unknown` — не повторять `create`, пока не проверены заказы пользователя |
| Перенос / смена ресурсов | `changeOrder(session, { timePeriod?, resourceGroups? }, { profileId?, userMessage?, isNeedAnnouncement?, signal? }?)` → `{ session, caseItem, reminderRestore }` | Время для нового состава — `listSlots(session, { searchPeriod, resourceGroups })` с тем же списком. Отказ с `failureAt` `BookingFailureAt.BeforeWrite` — заказ не менялся. Смена ресурсов заказчиком и гостем пока невозможна (у них нет `UpdateOrder`, ограничение сервера). **`reschedule.ts`**, **`change-resources.ts`**, **`optional-group-skip.ts`**, **`customer-change-resources.ts`**, **`reschedule-deadline-tag.ts`**, **`salon-reschedule.ts`**, **`salon-reminders.ts`** (`booking/via-wizard/`) |
| Что можно сделать с заказом или событием: права, срок отмены, окно регистрации | `orderActions(service, order, { now }?)` → `OrderActions` | Без HTTP по уже прочитанным услуге и заказу (событие — `service: null`). `cancelScope` сравнивайте с `NotAllowed`, а не по истинности. В мастере те же поля — `detail` шагов после создания |
| Отменить заказ мастера | `client.bookings.cancel(session, { profileId?, userMessage?, signal? }?)` → `{ session, caseItem }` | Заранее — `detail.cancelScope` и `cancelDeadline` («Отменить можно до …»). Отказ с `failureAt` `BookingFailureAt.BeforeWrite` — отмена не отправлялась, `AfterWrite` — участие отменено, перечитайте заказ. Сбой отмены после неприемлемой цены — заказ создан, но не отменён: хост сообщает сам. **`guest-payment.ts`**, **`cancel-deadline.ts`** |
| Заказ без сессии мастера: оплата и что с ним можно сделать | `client.bookings.getOrder(session \| { caseId, serviceId?, consumerSecurityToken?, consumerCaseParticipantId? }, { service?, signal? }?)` → `{ session, caseItem, service, detail }` | «Мои записи»: передавайте `result.service` прошлого вызова — услуга читается один раз; уже прочитанные заказ и услуга — `orderActions` без HTTP. **`guest-payment.ts`** |
| Статус заказа для показа («Мои записи», ответ агента «ваша запись ждёт подтверждения») | `detail.orderStatus` (`OrderStatus`) у `getOrder` и шагов после создания | Не `caseState` и не статус шага мастера. Публичной функции нет: гостю билет приносит только чтение его участника в `getOrder`. Тексты — хоста |
| Гость: открыть и оплатить заказ позже | `buildOrderOpenUrl({ caseId, consumerCaseParticipantId?, consumerSecurityToken?, goToPayment?, webAppUrl? })` → `string` | Ссылку — только самому гостю, не в логи: в ней секрет. Событие гость открывает той же ссылкой (данные — из ответа `cases.caseParticipationCheckIn`). **`guest-payment.ts`** |
| Отказы мастера | `TorrowSdkError` с `operation` `bookings.*`; причины — `BookingWizardErrorReason` | Отказы оплаты при создании — `PaymentProviderErrorDetail`; время, ресурс или количество заняты при `create` — `Conflict` без причины мастера, разбор — `getServiceOrderConflictReason`; не хватает мест или у клиента есть близкая запись — `Conflict` с `http.apiErrorName` `ApiErrorName.MaxNumberOfConsumers` / `ConsumerCaseTooClose`; ресурс не привязан к услуге — `InvalidInput` с `ApiErrorName.ResourceNotLinkedToService`: заказ не создан или не изменён, другое время не поможет, готовый текст — `publicMessage` у `changeOrder`, у остальных `serverError.message`. `changeOrder`: клиент переносит на время с другой стоимостью — `Conflict`, причина `OrderPriceChange` (суммы — `serverError.parameters`); близкая запись — `Conflict` без причины; в обоих случаях `UpdateOrder: NotApplied`, `publicMessage` — готовый текст. Могла ли запись выполниться — `error.failureAt` (`BookingFailureAt`, есть у каждого отказа `create`, `changeOrder`, `cancel`); состояние шага — `error.getEffectState(step)` |
| Низкоуровневый обход (без фасада) | `services.createOrder`, `getCheckInSchedule`, … | **`examples/node/booking/via-order-api/*.ts`** |

Свободные функции мастера — правила записи по уже прочитанным данным, без HTTP; экспорт основного входа
`@torrow/sdk-client`, в `client.bookings` их нет (объект-пространство имён мешал бы tree-shaking; N-2). JSDoc каждого
метода `bookings` называет связанные с ним функции.

| Функция | Что отвечает хосту | Рядом с методом |
| --- | --- | --- |
| `orderActions(service, order, { now }?)` → `OrderActions` | Что можно сделать с заказом или событием: `rescheduleAllowed`, `resourcesChangeAllowed`, `cancelScope` + срок `cancelDeadline`, окно регистрации `isRegistrationOpen` / `registrationOpensAt` / `registrationClosesAt`; событие без услуги — `orderActions(null, event)` | `getOrder`, `next` после создания (те же поля в `detail`), `changeOrder`, `cancel` |
| `resourceMinimumPrice(view, { durationSec?, amount?, service?, loyaltyCard? }?)` → `MinimumPrice` | «Цена от» кандидата до выбора времени, `hasSeveralTariffs` — показать «от» | `listResources`, `estimatePrice` |
| `serviceMinimumPrice(service, { loyaltyCard? }?)` → `MinimumPrice` | «Цена от» услуги до выбора времени | `estimatePrice` (`servicePrice`) |
| `defaultResourceAmount(view)` → `number` | Количество ресурса по умолчанию (`firstValue`, иначе 1) | `listResources`, `next` (строка без `amount`) |
| `resourceGroupLimits(group)` → `ResourceGroupLimits` | Сколько разных ресурсов группы выбирает клиент; `minResources` 0 — группа необязательна | `next` (деталь шага `Resource`), `listResources` |
| `bookingTimeRangeLimits(service)` → `BookingTimeRangeLimits \| undefined` | Пределы длины интервала для текущего пользователя («от 1 ч до 3 ч») без мастера; `undefined` — длину не выбирают, у владельца и менеджера `{ minDurationSec: 0 }` | `next` (деталь шага `Time`, `rangeLimits`), `listSlots` |
| `isAnyResourceAllowed(service, resourceGroupId)` → `boolean` | Можно ли ответить «любой ресурс» (`{ any: true }`) | `next` (`detail.anyResourceAllowed`), `listResources` |
| `bookingLoyaltyTransactions(resources, { service?, timePeriod? }?)` → `LoyaltyTransactionProperties[]` | «Будет начислено» по программам лояльности | `estimatePrice`, `listLoyaltyCards` |
| `bookingAvailabilityTime(timePeriod)` → `AvailabilityTime \| undefined` | Занятость клиента, которую `create` передаст в заказ | `create`, `listSlots` |
| `getServiceOrderConflictReason(error)` → `ServiceOrderConflictReason \| undefined` | Причина отказа `Conflict` при создании: время, ресурс или количество | `create` |
| `buildOrderOpenUrl({ caseId, consumerCaseParticipantId?, consumerSecurityToken?, goToPayment?, webAppUrl? })` → `string` | Ссылка, по которой клиент открывает заказ или событие (гостю — с токеном) | `create`, `getOrder` |

Рецепт «ближайшие слоты» (шаг Time):

```ts
const DAY = 24 * 60 * 60 * 1000;
const { horizon } = step.detail; // шаг Time
const limit = horizon.to ?? new Date(horizon.from.getTime() + 30 * DAY); // глубина поиска — политика хоста
for (let from = horizon.from; from < limit; from = new Date(from.getTime() + 3 * DAY)) {
  const to = new Date(Math.min(from.getTime() + 3 * DAY, limit.getTime()));
  const layout = await client.bookings.listSlots(session, { searchPeriod: { from, to } });
  if (layout.layout === BookingSlotsLayoutKind.ByDayPart && layout.days.length > 0) break; // ByDayPart по умолчанию
}
// пусто до limit — горизонт исчерпан: контакт — session.service.solutionData?.homeItemIds?.[0]
```

Рецепт «Аренда и диапазон дат»: один метод `listSlots`, хост отмечает подряд слоты с `joinsPrevious`.

```ts
const slots = await client.bookings.listSlots(session, { searchPeriod: window, layout: BookingSlotsLayoutKind.Flat });
// Шаг Time: rangeLimits есть только в режимах интервала (SelectTimeRange, SelectDateRange).
const limits = step.detail.rangeLimits;
if (limits) {
  // Пользователь отметил first и last; все слоты после first до last включительно — с joinsPrevious.
  const lengthSec = (last.to.getTime() - first.from.getTime()) / 1000;
  const fits = lengthSec >= limits.minDurationSec && (limits.maxDurationSec ?? Infinity) >= lengthSec;
  // fits === false — подсказать пределы; next всё равно отклонит такой интервал (TimePeriodOutOfRange)
}
({ session, step } = await client.bookings.next(session, {
  kind: BookingWizardStepKind.Time,
  timePeriod: { from: first.from, to: last.to },
}));
```

Рецепт «Сверка цены после создания» (вместо отклонённого контроля цены в `create`, F-1, р-6):

```ts
const created = await client.bookings.create(session);
const price = created.caseItem.caseSummary; // цена заказа, а не priceInfo услуги
if (price?.salePrice == null || price.currencyCode !== "RUB" || price.salePrice > 5000) {
  await client.bookings.cancel(created.session, { userMessage: "Цена выше согласованной" });
}
```

При оценке `PreliminaryMinimum` («от …», например со строкой «любой») сумма заказа может законно превысить итог
оценки — на цену ресурса, назначенного сервером. Политику — лимит, допуск, валюту, отсутствие цены, вопрос
пользователю — задаёт хост. Сбой `cancel` означает: заказ
создан, но не отменён; хост сообщает об этом сам.


## Услуга: запись, события и заказы, загрузка

**Виджет записи / гостевой заказ (браузер):** цепочка для услуги с шагом Time — `services.get` → `getCheckInSchedule({ type: CheckInScheduleType.FreeTimeSlots })` → выбранные `from`/`to` в `CreateOrderReq.orderInfo.timePeriod` → `createOrder` → `OrderResp.consumerSecurityToken` → `cases.get({ securityToken })` → `getTicketPaymentUrl`. `getTimetable` возвращает события/заказы (`TimetableCase[]`), а не вычисленные свободные окна. При ресурсных шагах дополнительно используй `getServiceResources*` и передавай выбранные ресурсы в расчёт/заказ. Выбор типа услуги, ресурсов, количества и порядка шагов: **`docs/guides/order-service-configuration.md`**. Живые страницы: **`examples/browser/booking-widget/`**, **`examples/browser/guest-order/`**; CORS/proxy/secrets — **`examples/browser/README.md`**. Headless-оркестрация тех же шагов — примеры **`examples/node/booking/via-order-api/*.ts`**.

**Термины:** в продукте удобно говорить **«событие»** — общая сущность; **«заказ»** — **частный случай события**, который создаётся через **услугу** (`createOrder`). **Обычное событие** пользователь может создать **напрямую**, без привязки к услуге (`client.cases.create(body, options)` — см. раздел **«События»** ниже). В REST и SDK домен по-прежнему называется **`cases`**, DTO — **`CaseItem`**.

| Намерение | Куда в SDK | Пример / примечание |
|-----------|------------|---------------------|
| **Создать заказ (событие через услугу)** | `client.services.createOrder(serviceId, body)` | `POST /api/v1/services/{serviceId}/order`, тело `CreateOrderReq` → `OrderResp`. Отказы сервера до первой записи (`SERVICE_IS_NOT_AVAILABLE_AT_TIME`, `REQUESTED_RESOURCE_IS_NOT_AVAILABLE`, `REQUESTED_RESOURCE_QUANTITY_IS_NOT_AVAILABLE`, при любом статусе: 409, на прежних версиях сервера — 500) — `Conflict` с effect `CreateOrder: NotApplied` (`error.getEffectState(PaymentProviderEffectStep.CreateOrder)`), причина — `getServiceOrderConflictReason`; не хватает мест или у клиента есть близкая запись (`ApiErrorName.MaxNumberOfConsumers`, `ConsumerCaseTooClose`) — `Conflict`, `NotApplied` только при подтверждённом откате; ресурс не привязан к услуге (`ApiErrorName.ResourceNotLinkedToService`, 400) — `InvalidInput`, `CreateOrder: NotApplied`, id — `serverError.parameters.resource_id_list`; не выбран способ оплаты (`AT_LEAST_ONE_PAYMENT_RESOURCE_REQUIRED`, 500) — `InvalidInput`, `PaymentResourceRequired`, `CreateOrder: NotApplied`; любой отказ, после которого сервер подтвердил откат заказа, — `CreateOrder: NotApplied`; отказ оплаты без подтверждённого отката — `CreateOrder: Unknown` (строка «Оплата: отказ при записи»); другим отказам effects не добавляются. Сквозные Node-сценарии: **`examples/node/booking/via-order-api/*.ts`**; browser — **`examples/browser/booking-widget/`**. |
| **Настроить оплату ресурса** (параметры провайдера) | `paymentProperties` в **`client.resources.patch`** / **`create`** / **`update`** ресурса `usageType: Payment`; правила полей — данные **`paymentParameterCatalog`** (`providers[paymentProviderType]`: `isParametersRequired`, `fields` — `name`, `valueKind`, `isRequired`, `isNullable`, `isSecret`; общие тексты — `commonFields`) | Справочник — для формы, JSON Schema и маскирования секретов; SDK проверяет запись по нему же, `discriminator` подставляет сам. `PaymentProviderType` — 13 рабочих провайдеров: `UnknownPaymentProviderType`, `QiwiB2B`, `GateLine` и провайдер новее SDK читаются как `Cash`. Node: **`item-resources/resource-items-patch.ts`** |
| **Подключить / отключить оплату услуги** | Новая услуга: **`ServiceBuilder.addPayment({ resourceIds })`** → `services.create`. Существующая: **`client.services.setPaymentResources(serviceId, resourceIds, { versionToCheck?, signal? })`** → `ServicePaymentResourcesResult` (`changed`, `paymentGroupId`; `[]` отключает оплату) | Группа оплаты (`usageType: Payment`) — источник истины об оплате; не пустая, не более одной; шаг оплаты всегда последний (P5: иначе отказ `PaymentStepNotLast`, `problems[0].path: stepDescriptionList`, кроме `services.update`; явный `stepOrder` за шагом оплаты в builder — `TorrowSdkError` `InvalidInput` сразу; `setPaymentResources` переносит шаг оплаты в конец; шаг добавляется и услуге `Appeal` без других шагов, без шага остаётся только услуга без `sessionDurationProperties`). Мастер записи спрашивает способ оплаты по группе и без сохранённого шага; `bookings.create` без способа — `PaymentProvider` / `PaymentResourceRequired` до HTTP. Способ оплаты (`resources.create`, `usageType: Payment`, `paymentProperties`) создаётся в профиле **до** услуги. Нарушения — `TorrowSdkError` `InvalidInput` с `problems[0]` (`code` — правило, `path` — поле услуги) до HTTP. Node: **`item-services/services-payment-resources.ts`**, **`booking/via-order-api/salon-payment.ts`**, **`booking/via-wizard/appeal-payment-group.ts`**. Удалённые `addPaymentGroup` / `addPaymentStep` / `setResourceGroupResourceIds` — см. CHANGELOG 0.40.0. |
| **Требования к информационным полям услуги (контакт при CRM)** | `participateFieldRequirements` в теле `services.create` / `ServiceBuilder` / `services.patch` | Тип — `InformationFieldRequirements`; каждое требование — `InformationFieldRequirementType.Optional` или `Required`, поле, которое не нужно спрашивать, в список не включают (иную обязательность сервер отклоняет: HTTP 400, `CANNOT_HAVE_VALUE`). У каждого требования — тип и непустой `name`; стандартный тип не повторяется. Требования могут быть пустыми (запись без имени и контакта); имя не обязательно никогда. Только у услуги с системой лояльности (`loyaltyTransactionPropertiesList`) нужен `RequiredField` для `MainPhone` / `VerifiedMainPhone` / `MainEmail` / `VerifiedMainEmail` (`Additional*` не засчитываются) — по нему сервер находит клиента в CRM; редактор приложения строже. SDK требования и подписи **не добавляет**; при нарушении `ServiceBuilder.build`, `services.create`, `patch` (с полями конфигурации, в том числе `loyaltyTransactionPropertiesList`) и `setPaymentResources` отказывают (`field: participateFieldRequirements`, `reason`: `RequiredContactFieldMissing`, `InformationFieldNameRequired`, `InformationFieldTypeRequired`, `DuplicateInformationField`). `services.update` отклоняет только `name: null` (сервер отвечает 500). При оплате контакт нужен для чека: `bookings.create` без email/телефона клиента отказывает до HTTP (`PaymentProvider` / `CustomerDataRequired`); `services.createOrder` не проверяет. |
| **Оплата: отказ при записи** | `TorrowSdkError` из `services.createOrder` / `bookings.create` с **`PaymentProviderErrorDetail`** | Источник — именованная ошибка оплаты сервера (`http.apiErrorName`), одинаковая для всех провайдеров. `reason`: **`ProviderMisconfigured`** (`PAYMENT_PROVIDER_MISCONFIGURED`, 409: параметры способа оплаты неверны — исправляет владелец, `InvalidState`), **`CustomerDataRequired`** (`PAYMENT_CUSTOMER_DATA_REQUIRED`, 400: нужен email/телефон клиента, `InvalidInput`), **`ProviderRejected`** (`PAYMENT_PROVIDER_REJECTED`, 502), **`ProviderUnavailable`** (`PAYMENT_PROVIDER_UNAVAILABLE`, 503: повтор позже), **`PaymentResourceRequired`** (`AT_LEAST_ONE_PAYMENT_RESOURCE_REQUIRED`, 500: не выбран способ оплаты, `InvalidInput`). `providerCode` — числовой код провайдера, `providerType` — провайдер; `publicMessage` — русский текст с провайдером и его сообщением. Старый сервер (500 `INTERNAL`) распознаётся по тексту. Создан ли заказ — effect `CreateOrder`: `NotApplied` у `PaymentResourceRequired` (сервер проверяет выбор способа до записи заказа — попросить выбрать способ) и у любого отказа, после которого сервер подтвердил откат заказа (сразу предложить другой способ оплаты или исправить контакт); иначе `Unknown` — сервер сохранил заказ до отказа и не подтвердил его удаление: говорить «проверьте свои записи», а не предлагать повтор (повтор может создать второй заказ). Что остаётся после отказа — field-docs шага `PaymentProviderEffectStep.CreateOrder` (`paymentProviderEffectStepFieldDocEntries`). Отказы `bookings.create` до HTTP (не выбран способ оплаты, нет контакта для чека) — `NotApplied`, `request: NotStarted`. Ответ сервера (имя, текст, `parameters`) — в `serverError`. Node: **`booking/via-wizard/salon-payment-tinkoff.ts`**. |
| **Оплата: отказ при чекине и изменении заказа** | `TorrowSdkError` с **`PaymentProviderErrorDetail`** из `cases.caseParticipationCheckIn`, `services.updateOrder` / `updateOrderInfo` / `changeOrderService`, `bookings.changeOrder`, `cases.planCase` / `takeInWork` / `returnToVerification` | Сервер создаёт платёж **после** сохранения чекина и не откатывает: effects `CheckIn: Applied`, `CreatePayment: NotApplied` (плюс `UpdateOrder` / `ChangeCaseState: Applied` — изменение заказа или смена состояния уже сохранены). `PaymentResourceRequired` — до сохранения участия (`CheckIn: NotApplied`). Причины, `providerCode`, `providerType`, `publicMessage` — как при записи. Участие остаётся ждать оплаты (`Booking`) и занимает место: повторить тот же вызов после исправления причины или отменить участие (`cases.cancelCaseParticipation`); чего у такого участия нет и почему гостю повтор даёт второе участие — field-docs шага `PaymentProviderEffectStep.CheckIn` (`paymentProviderEffectStepFieldDocEntries`). |
| **Событие: участники, чекин, отмена, смена статуса исполнителя** | `client.cases.listCaseParticipants`, `caseParticipationCheckIn`, `cancelCase`, `rejectCase`, `planCase`, `completeCase`, … | Полный набор — `client.cases` в [sdk-methods.md](sdk-methods.md). |
| **Оплата: загрузить событие-заказ (покупатель, гость)** | `client.cases.get(caseId, { … })` | После **`createOrder`** возьми id события из **`OrderResp.order?.id`** (поле **`order`** — это **`CaseItem`**). **`GET /api/v1/cases/{torrowId}`**. **`personalInfo.ticketResource`** сервер заполняет только участнику-потребителю, который читает заказ сам. Для **гостя**: query **`securityToken`** (часто **`OrderResp.consumerSecurityToken`**), при необходимости **`caseParticipantId`** — иначе билет не придёт. Browser: **`examples/browser/guest-order/`**. Владелец услуги здесь билета **не** увидит — см. строку ниже. |
| **Оплата: билет заказа у владельца услуги / регистратора** | **`client.cases.getConsumerTicket(caseId, { profileId?, caseParticipantId? })`** (без HTTP — **`findConsumerTicket(await cases.listCaseParticipants(caseId))`**) | Билет принадлежит участнику-потребителю: **`GET /api/v1/cases/{id}/caseparticipants`** → участник **`Consumer`** → **`ticketResource`**. Результат **`CaseConsumerTicket`**: **`state`** (`Waiting` / `Paid`), нормализованный **`paymentUrl`** (для `Cash` нет), **`paymentProviderType`**, **`caseParticipantId`**; параметры провайдера не возвращаются. Node: **`booking/via-order-api/salon-payment.ts`**, **`booking/via-wizard/salon-payment.ts`**. |
| **Оплата: подтвердить / снять подтверждение (владелец, наличные)** | **`client.cases.confirmPayment(caseId, { ticket, profileId }, { isNeedAnnouncement?, userMessage?, signal? }?)`** / **`client.cases.revokePaymentConfirmation(...)`** → `CasePaymentConfirmationResult` (`ticket`, `participantState?`) | `ticket` — `CaseConsumerTicket` из **`getConsumerTicket`** (нужны `ticketResourceId`, `caseParticipantId`); `profileId` (wire `registrarProfileId`) — профиль текущего пользователя с правом на операцию; `userMessage` (wire `message`) — комментарий в уведомлении. Подтверждение: билет → `Paid` (`paymentConfirmationSource: Manager`), участник `Booking` → `Registered` (`Approving` при подтверждении участия), транзакции лояльности фиксируются. Снятие: билет → `Waiting`, участник **не** откатывается, транзакции → `Reserved`. SDK перечитывает билет после изменения; отказ после принятого изменения несёт `effects` `CasePaymentEffectStep.ChangePaymentConfirmation: Applied` — не повторять вызов. Нет ключа билета или профиля — `InvalidInput` до HTTP. Повторы сервер не проверяет (уведомления `ApproveMoneyReceive` / `RejectMoneyReceive` уйдут снова; `isNeedAnnouncement: false` отключает, по умолчанию `true`). Node: **`booking/via-order-api/salon-payment-confirm.ts`**. |
| **Оплата: URL страницы / провайдера** | **`getTicketPaymentUrl(caseItem)`** (и при необходимости **`getTicketPaymentUrlRaw`**, **`normalizePaymentUrl`**) | Импорт из **`@torrow/sdk-client`**. Источник в DTO: **`personalInfo.ticketResource.ticketProperties.paymentUrl`** — работает для покупателя (своей сессией) и гостя (с `securityToken`); у владельца услуги / регистратора даёт `undefined` — им **`client.cases.getConsumerTicket(...).paymentUrl`**. Таблица «кто читает → где билет» — **`docs/guides/order-service-configuration.md`** (оплата). |
| **Оплата: `paymentUrl` ещё пуст** | Снова **`client.cases.get`** с теми же параметрами доступа | Короткая задержка и повтор — ответственность приложения; browser-поток см. в **`guest-order`**. |
| Шаг мастера: **доступные ресурсы** | `client.services.getServiceResources`, `getServiceResourcesWithDetalization` | Сквозные сценарии **`booking/via-order-api/*.ts`**, обход — **`_shared/book-via-order-api.ts`** + **`demo-service.ts`**. |
| Шаг мастера: **свободные слоты времени** | `client.services.getCheckInSchedule` с `type: CheckInScheduleType.FreeTimeSlots` | Browser **`booking-widget`**; Node **`booking/via-order-api/*.ts`**. |
| Расписание событий/заказов услуги | `client.services.getTimetable` | Не использовать как список свободных слотов; отдельного примера на пустой услуге больше нет. |
| **Агрегаты расписания** услуги | `client.services.getTimetableStatistics` | **`services-timetable-statistics.ts`**. |
| **Окна записи на услугу** (чекин) | `client.services.getCheckInSchedule` | Сквозные сценарии **`booking/via-order-api/*.ts`** получают и реально выбирают свободный интервал. |
| **Пересчёт окон чекина** | `client.services.getReCheckInSchedule` | Нужен связанный заказ (`caseId`) и `timePeriod`; отдельный пример с несвязанным кейсом удалён как невалидный. |
| **Загруженность по ресурсам услуги** | `client.services.getWorkloadInfo(body)` | Самостоятельного примера на пустой услуге нет; проверяй метод на услуге с реальными заказами. |
| **Расписание на стороне Resource** | `client.resources.getTimetable`, `getTimetableStatistics` | **`resource-items-get-timetable.ts`**. |
| **Загрузка ресурса** (полосы занятости) | `client.resources.getWorkload` | Вызывать для ресурса, участвующего в реальном заказе; пример с пустым ресурсом удалён как неинформативный. |
| Исполнитель: **забрать / вернуть заказ** | `client.resources.pickOrder`, `returnOrder` | Требуется ресурс с реальной очередью заказов; примеры, принимавшие ожидаемую ошибку за успех, удалены. |
| **Поиск контактов / заметок / календарей / кейсов / ресурсов / услуг** (текст, гео, пагинация) | **`client.search.contacts`**, **`notes`**, **`calendars`**, **`cases`**, **`resources`**, **`services`** | Страница **`ListPage<*View>`** `{ items, hasMore }`: `take` — любое целое ≥ 0 (по умолчанию 20; сервер без `take` отдал бы пустой список), следующая страница — `skip + take`, пока `hasMore`; больше 30 строк — несколько запросов; у `contacts` строку за страницей SDK проверяет отдельным запросом `take: 1` после полной страницы. У текста `@uniquename` страница может быть короче `take`. В текстовую выдачу попадают только элементы с **`publicityType`** **`PublicAvailable`** / **`PublicWithRequest`** (`Personal` / `Link` — нет). Новый item сразу создавайте с `options.publicityType`; для уже существующего используйте **`updatePublicity`**. Индекс асинхронный. Таблица: **`docs/guides/participation.md`** §3. Пример: **`search-contacts.ts`**. MCP: **`mcpSearchFieldCatalog`** (`SearchSdkMethods`, …). |
| **Рекомендации / рядом с точкой** | **`client.search.advisedItems`** | Query **`AdvisedItemsSearchQuery`**: **`NearLocation`** (lat/lon) или **`Recommendation`**. Enum **`AdvisedItemType`**. Пример: **`search-advised-items.ts`** (СПб). MCP: **`AdvisedItemsSearchQuery`**, **`AdvisedItemType`**. |
| **Вложения заметки: загрузка, метаданные** | **`client.notes.prepareAndUploadFiles`** → `create` / `patch`; низкоуровнево **`client.notes.storage.*`** (`uploadFile`, `getFileInfo`, `getImageInfo`) | См. «Аватар элемента». Текст: **`notes-file-text-urls.ts`**; картинка в **`files`** и копия в **`image`**: **`notes-file-image-urls.ts`**, **`notes-avatar.ts`**. Загрузка клиентом по URL: **`client.notes.prepareFileUploadUrls`**, **`notes-file-upload-urls.ts`**. |
| **Создать заметку Link / обновить с проверяемой версией** | **`client.notes.create`**, **`client.notes.update`**, **`client.notes.updatePublicity`** | `NoteItemForCreateOrUpdate` требует явный `data:string`, сохраняет `meta: { version }` для update и не содержит публичность. При create передайте `publicityType: PublicityType.Link` в options; пропуск даёт `Personal`. Существующую заметку меняет только `updatePublicity`. Примеры: **`notes-create.ts`**, **`notes-crud.ts`**, **`notes-update-publicity.ts`**. Поля даты и времени в ответах — `Date`. |

## Уведомления и автоотмена

Действия заказа (`CaseAction`) — элементы `caseActionList` услуги и заказа; отдельных эндпоинтов нет, запись идёт
обычными `services.*` / `cases.*` / `ServiceBuilder`. Сначала — готовый набор `CaseActionPresets`, затем функции
`CaseActions`, билдер — для остального; ограничения сервера — в их JSDoc, сценарии — `examples/node/case-actions/`; термины — глоссарий **`packages/sdk-client/GLOSSARY.md`** «Действия
заказа». Все точки входа импортируются из **`@torrow/sdk-client`**, каталог фраз — из
**`@torrow/sdk-case-action-texts`**. MCP-описания полей: **`caseActionNestedFieldDocCatalog`** (`CaseAction*`) в
**`@torrow/sdk-docs`**.

| Намерение | Куда в SDK | Пример / примечание |
|-----------|------------|---------------------|
| **Типы действия** | `CaseAction`, `CaseActionTrigger`, `CaseActionNotification`, `CaseActionChannelMessage`, `CaseActionLocalizedMessage`, `CaseActionLocalizedText`, `CaseActionParticipantFilter`, `CaseActionConditions`, `CaseActionOperationProperties`, `CaseActionChangeProperties`, `CaseActionConfirmationProperties`, `CaseActionIntegrationProperties`; enum `CaseActionType`, `CaseActionTriggerType`, `CaseEventType`, `UserType.Any` | `type`, `trigger`, `caseParticipantFilter` обязательны; `emailOptions` в модели нет (шлюз его отбрасывает). |
| **Собрать одно действие** | `CaseActions.reminder` / `cancelUnconfirmed` / `requestConfirmation` / `changeCase` / `integrationEvent` | Явные умолчания (все каналы, окно 0..86340, `UserType.Any`). **`case-actions-service-reminder.ts`**. |
| **Момент срабатывания** | `CaseActionTrigger.relativeToStart` / `relativeToCreate` / `relativeToEnd` / `onOperation(...CaseEventType)`; `SECONDS_PER_MINUTE/HOUR/DAY` | Целые секунды со знаком (`relativeToStart(-3_600)` — за час до начала); иначе `InvalidInput`. |
| **Получатели и сообщения** | `CaseActionRecipients.customer()` / `executor()`; `CaseActionMessage.channels(channels, texts, { template })` | Первый язык — default (сервер отправляет только его); одно сообщение на канал. |
| **Текст уведомления без ручного Liquid** | `CaseActionTemplate.standard(options)` / `raw()`; `caseMessage` + `CaseMessageVar.of(CaseMessageVariable.*)`; `CaseActionText.fromPhrase` / `render` / `parse` / `validate` | Флаги footer — `CaseActionTemplateOptions` (`hide*`, `timeZone`, `labels`). **`case-actions-message-texts.ts`**. |
| **Подключить канал Max** | `connectCaseActionsMax(list)` или правка `{ kind: CaseActionEditKind.ConnectMax }` | Копия сообщения Telegram с `max_header`/`max_footer`; существующие сообщения Max не трогает. |
| **Набор действий по умолчанию (без оплаты)** | `CaseActionPresets.base({ languages, texts, channels?, overrides?, actions?, remindRelativeToStart?, ...CaseActionTemplateOptions })` | 11 уведомлений; `texts` (`CaseActionPresetTexts` — `{ catalog, formatDuration? }`) — обычно `defaultCaseActionPresetTexts` из `@torrow/sdk-case-action-texts`. `overrides` (`CaseActionTextOverrides`) — замены поверх каталога по каналам: объект меняет только заданные каналы, строка — все каналы фразы, Telegram без Max переносится в Max; вместо объекта — синхронная функция-источник `CaseActionTextResolver` `({ key, language, phrase }) => замена | undefined` (свой словарь, i18next; **`case-actions-text-resolver.ts`**); `actions` (`CaseActionPresetActions`) — правки действий по ключу: `false` исключает, объект правит `participantStates` / `caseStates` / `channels` (подмножество каналов набора; пустой — только молчаливая автоотмена), функция правит собранное действие (`rid` ключа восстанавливается; триггер действий со сроком не меняется); проблемы текстов и правок — `InvalidInput` с `CaseActionPresetErrorDetail`, итог проверяется `validateCaseActions`. **`case-actions-base-preset.ts`**. |
| **Набор с оплатой (напоминание, автоотмена неоплаченной брони)** | `CaseActionPresets.withPayment({ ..., texts, payReminderRelativeToCreate?, cancelUnpaidRelativeToCreate? })` | 18 действий; `{duration}` = разность сроков через `texts.formatDuration` (в `defaultCaseActionPresetTexts` — `formatCaseActionDuration`); без форматтера фраза с `{duration}` — `InvalidInput` (`DurationFormatterMissing`), своя фраза без `{duration}` работает. **`case-actions-payment-preset.ts`**, **`item-services/services-payment-resources.ts`**. |
| **Наборы с общими настройками приложения** | `CaseActionPresets.configure(settings)` → `presets.base(options?)` / `presets.withPayment(options?)` | `settings` — все параметры наборов, кроме сроков (`texts` обязателен, `languages` — здесь или в вызове). Поле вызова заменяет скалярное поле настроек; `overrides` и `actions` — слои «настройки → вызов» (`true` в вызове возвращает исключённое в настройках); сроки — только в вызове. Проверка — при каждом вызове; функции без `this` можно передавать отдельно. **`case-actions-configured-presets.ts`**. |
| **Задать список при создании услуги** | `ServiceBuilder.withCaseActions(list)` → `services.create` | **`item-services/services-create.ts`**, **`services-create-extended.ts`**, **`service-create-with-resources.ts`**. |
| **Одна правка сохранённого списка** | `addCaseAction`, `removeCaseActions`, `replaceCaseAction`, `updateCaseActions`, `findCaseActions` (`CaseActionFilter`: `rid` без учёта регистра, `type`, `trigger`, `operation`, `recipient`; предикатов нет — свой отбор `list.filter`) → `services.patch` / `cases.patch` с `versionToCheck` | Иммутабельны; `replaceCaseAction` / `updateCaseActions` без совпадения — `InvalidInput`, замена без `rid` наследует `rid` заменённого действия, `updateCaseActions` правит все совпадения объектом `CaseActionPatch` и всегда сохраняет их `rid`; адресатов и тип меняет только замена целиком `replaceCaseAction`. Для созданной услуги или заказа проще `services.editCaseActions` / `cases.editCaseActions` (чтение и версия — внутри). **`item-services/services-patch.ts`**, **`item-cases/cases-patch.ts`**. |
| **Найти действие набора по умолчанию (и в списке с сервера)** | `CaseActionPresetKey.*` как фильтр в `findCaseActions` / `removeCaseActions` / `replaceCaseAction` / `updateCaseActions` и в `match` правок `CaseActionEdit`; `CaseActionPresets.match(key)` (фильтр `{ rid }` для составных фильтров), `CaseActionPresets.keyOf(action)`, `CaseActionPresets.ridOf(key)` | Ключ = `{ rid }` с постоянным `rid` ключа, одинаковый во всех услугах и в `base`/`withPayment`; у списков из веб-интерфейса `rid` случайные — `keyOf` → `undefined`. **`case-actions-preset-rids.ts`**. |
| **Поправить действия созданной услуги одним вызовом** | `client.services.editCaseActions(serviceId, [{ kind: CaseActionEditKind.Update, match: CaseActionPresetKey.X, patch }, …], { versionToCheck?, signal? })` → `TorrowItemPatchResult<ServiceItem>`; `CaseActionEdit`, `CaseActionPatch` | Правки — JSON-данные, форма проверяется до HTTP. Один GET → `applyCaseActionEdits` → максимум один CAS PUT; без изменений — без PUT, `changed: false`. Проверяются только новые и изменённые действия + дубли `rid`; нетронутые пишутся как прочитаны (списки из веб-интерфейса редактируемы). Ошибка применения правки — `InvalidInput`, без PUT. **`case-actions-edit-service.ts`**. |
| **Поправить действия заказа одним вызовом** | `client.cases.editCaseActions(caseId, edits, { versionToCheck?, signal? })` → `CaseActionsEditResult` (`TorrowItemPatchResult<CaseItem>` + `source: CaseActionSource`) | Как `services.editCaseActions`; заказ без своего списка начинает со списка услуги (GET услуги, `rid` сохраняются, `source: Service`) и получает свой список только при изменениях. Пустой итог при непустом исходном — `InvalidInput` (вернуть наследование — `cases.patch(id, { caseActionList: null })`). **`case-actions-edit-case.ts`**. |
| **Несколько правок подряд** | `applyCaseActionEdits(list, edits: CaseActionEdit[])` — `{ kind: CaseActionEditKind.Add | Remove | Replace | Update | ConnectMax, match?, action?, patch? }` | Правки — данные (передаются через JSON), применяются по порядку функциями списка; итог проверяет `validateCaseActions` (все `problems`, в т. ч. `DuplicateRid`) и запись. **`case-actions-apply-edits.ts`**, **`case-actions-preset-rids.ts`**; правку созданной услуги одним вызовом см. строку `services.editCaseActions`. |
| **Проверить список до записи** | `validateCaseActions(list)` → `CaseActionProblem[]` (`CaseActionProblemReason`) | Записи `services.*` / `cases.*` вызывают её сами: `TorrowSdkError` `InvalidInput`, `detail.domain === TorrowSdkErrorDomain.CaseActions`, все проблемы — `error.problems`, без HTTP. |
| **Какие действия реально применяются к заказу** | `client.cases.getEffectiveCaseActions(caseId, { signal })` → `EffectiveCaseActions { source: CaseActionSource, actions }` | Свой непустой список заказа или список услуги. **`case-actions-effective.ts`**. |
| **Вернуть заказ к действиям услуги** | `client.cases.patch(caseId, { caseActionList: null })` | Списки не сливаются; пустой список тоже наследует, отключить уведомления им нельзя. |

Ограничения сервера: уходит только текст языка по умолчанию; у заказа без `startDate` не срабатывает ни один триггер;
сервер действия не валидирует и некорректные молча не исполняет.

## Личные напоминания

Личное напоминание (`PersonalReminder`) принадлежит пользователю, а не элементу: сервер хранит список в личной связи
пользователя с элементом (Contact, Note, Context, Calendar, Case, Service, Resource), другие пользователи его не видят.
Это не действие заказа `CaseActions.reminder` (оно в самом элементе и уходит участникам события, см. раздел выше) и не
`MemorableDate.needsReminder` контакта. Поведение сервера описано ниже.

| Намерение | Куда в SDK | Пример / примечание |
|-----------|------------|---------------------|
| **Собрать напоминание** | `PersonalReminders.create({ date, name?, repeat?, channels?, deliveryStrategy?, needConfirmation?, rid?, repeatBeginDate?, remainingCount? })` — та же форма `PersonalReminderDescription`, что возвращает `describe` | Умолчания приложения для незаданных полей: новый `rid`, `channels: [DeliveryChannel.Push]`, `DeliveryStrategy.FirstDelivered`, `needConfirmation: true`, у повтора `repeatBeginDate` = `date`. Каналы — только Push/Email без повторов; `channels: []` допустим, но сервер такое напоминание сохраняет и не отправляет. **За N минут до начала `begin`** (как в приложении: прошедший момент — само начало): `const at = begin.getTime() - N * 60_000; PersonalReminders.create({ date: new Date(at < Date.now() ? begin.getTime() : at) })`. **`item-notes/notes-update-reminders.ts`**; оба канала, `DeliveryStrategy.All`, `channels: []` — **`item-notes/notes-reminders-channels.ts`**. |
| **Повторяющееся напоминание** | `PersonalReminders.create({ date, repeat: Recurrence })` — общая модель повтора (`RecurrenceFrequency`, `weekdays`, `months`, `endDate`, `timeZone`); повтор вне частот — `{ frequency: RecurrenceFrequency.Custom, cron }` (UTC, как есть) | Cron как у приложения, от `date`; дни недели переводятся из `timeZone` в UTC. Окончание — только `endDate` (числа срабатываний нет: сервер сам уменьшает `remainingCount` при записи). `Interval` и чередование недель `weeks` — `InvalidInput`: сервер у напоминаний их не выполняет; прочитанные такие напоминания (пишет приложение) записываются, о них сообщает `personalReminderDeliveryWarnings`. **`item-notes/notes-reminders-recurring.ts`** (Daily, Weekly в `Asia/Tokyo`), **`item-notes/notes-reminders-channels.ts`** (Custom). |
| **Разобрать прочитанное напоминание и собрать обратно** | `PersonalReminders.describe(reminder, { timeZone? })` → `PersonalReminderDescription`; обратно — `PersonalReminders.create(description)` | Момент (`date` — ближайшее срабатывание по расчёту сервера), название, повтор `Recurrence`, каналы и стратегия, `needConfirmation`, `rid`, `remainingCount` (сколько осталось) и `repeatBeginDate` (не пришедший — `null`). `create(describe(r))` сохраняет смысл; при записи сервер уменьшит `remainingCount`. «За N минут до начала» не распознаётся. Сервер часовой пояс не хранит: `timeZone` передаёт вызывающий, тот же, что при сборке, иначе дни недели читаются по UTC; после смены летнего времени день недели около местной полуночи может прочитаться соседним — так напоминание и срабатывает. **`item-notes/notes-reminders-recurring.ts`** (describe → create → повторная запись без изменения смысла). |
| **Повтор: собрать и разобрать `RecurringConditions`** | `recurrenceToRecurringConditions(recurrence, anchor)`, `recurrenceFromRecurringConditions(conditions, { anchor, timeZone? })` | Общая модель `Recurrence` для напоминаний (`anchor` = `date`) и диапазонов расписания (`anchor` = `beginning`); cron как у приложения, нераспознанный — `RecurrenceFrequency.Custom`; `null` — повтора нет. Обе стороны с `timeZone` — **`item-notes/notes-reminders-recurring.ts`**. |
| **Записать список целиком** | `client.<domain>.updateReminders(itemId, reminders, { signal? })` | Заменяет весь список, `[]` очищает. Версии (CAS) и анонса нет — побеждает последняя запись. Прочитать — `get(...).personalInfo.personalReminders`. |
| **Добавить, изменить или удалить одно напоминание** | `client.<domain>.editReminders(itemId, (reminders) => reminders.add(r) / .update(rid, patch) / .remove(rid) / .clear(), { signal? })` → `PersonalRemindersEditResult { changed, reminders, meta? }`; `clearReminders(itemId)`; `PersonalReminderListBuilder` | Одно чтение и максимум одна запись всего списка; без изменений — без записи. Отработавшие напоминания (`isPersonalReminderSpent`: разовые с наступившим моментом, исчерпанные повторяющиеся) сервер не убирает и считает в лимите 5 — `editReminders` отбрасывает их до правки, с сервера они уходят с первой настоящей правкой; при чтении скрывайте их той же функцией, перед `updateReminders` — фильтруйте сами. Неизвестный `rid` или невалидный итог — `InvalidInput` без записи. Версии нет; каждая запись уменьшает `remainingCount` ближайшего повторяющегося напоминания. **`item-notes/notes-reminders-edit.ts`**. |
| **Напоминания при создании события / записи на услугу** | `cases.create(item, { profileId, checkIn: { reminders } })`; мастер записи `bookings.create(session, { reminders })`; `services.createOrder` → `checkInProperties[].reminders` | Напоминания создателя задаются только внутри `checkIn` (сервер сохраняет их лишь вместе с участием создателя); `checkIn` без `profileId` — `InvalidInput` `ProfileRequired`. `bookings.create`: сервер сохраняет напоминания клиенту записи, поэтому только когда клиент — профиль текущего пользователя (иначе `ConsumerNotCurrentUser`: без профиля сервер их теряет, чужому профилю или карте пишет в его список; `services.createOrder` этого не проверяет), без `reminders` — без напоминаний; гость (без access token) с непустым списком — `InvalidInput` `SignInRequired` до HTTP; «за N минут до начала» — рецепт из «Собрать напоминание» с `begin` = выбранный `selection.timePeriod.from`. **`item-cases/cases-create-with-options.ts`** (от `beginDate` тела), **`booking/via-wizard/salon-reminders.ts`**. |
| **Перенести событие, сохранив напоминания** | `cases.patch(id, { beginDate, endDate })` → `CasePatchResult` (+ `reminderRestore: SideStepOutcome`); так же `cases.update` → `CaseItem` (сбой шага — отказ с `effects` `CaseUpdateEffectStep.UpdateCase: Applied`, `RestoreReminders: NotApplied`/`Unknown`), `cases.editCaseActions`, `bookings.changeOrder` → `BookingChangeOrderResult` | Восстановление встроено, без флага: сервер при **любой** записи события участником удаляет прошедшие напоминания и раньше старого начала. SDK сравнивает предсказанный итог сервера с прежним списком, сдвинутым на разницу начал (`shiftPersonalReminders`), и при отличии пишет `PUT /cases/{id}/reminders`. Запросы: `cases.patch` / `editCaseActions` — снимок из своего GET; `cases.update` — дополнительный GET (только с Bearer; `bookings.changeOrder` — то же чтение заказа, что ради правил и состава; у `cases.update` — с теми же `profileId` / `securityToken` / `signal`). Если снимок не подтверждает участие (`personalInfo.caseParticipant`), итог сервера не предсказывается: после записи события — ещё один GET с теми же параметрами, запись — только если список отличается. `SideStepState`: `Applied` / `NotRequired` (итог совпал, нет напоминаний, гость без Bearer, no-op) / `Failed` с `error` (отказ чтения, проверки или записи; запись могла примениться — перечитайте напоминания); сбой шага не отклоняет запись события (кроме `cases.update`: там отказ с `effects`, событие записано). Только текущий пользователь; другие участники — как оставил сервер. Вручную (`shiftPersonalReminders` + `updateReminders`): при `Failed` (после повторного чтения) и для `services.updateOrder*` / `updateOrderInfo` / `changeOrderService` / `cases.applyJsonPatch`. **`item-cases/cases-reminder-reschedule.ts`** (перенос и смена имени), **`booking/via-wizard/salon-reminders.ts`** (`bookings.reschedule`). |
| **Проверить список до записи** | `validatePersonalReminders(list, path?)` → `PersonalReminderProblem[]` (`PersonalReminderProblemReason`); `PERSONAL_REMINDERS_MAX_COUNT`, `PERSONAL_REMINDER_MAX_OCCURRENCES_PER_HOUR` | Все пути записи вызывают её сами: `TorrowSdkError` `InvalidInput`, `detail.domain === TorrowSdkErrorDomain.PersonalReminders`, без HTTP. Лимит 5, каналы Email/Push, cron 5–6 полей и не чаще 20 раз в час, уникальный `rid`. Риски доставки запись не блокируют — см. «Предупреждения о доставке». |
| **Предупреждения о доставке** | `personalReminderDeliveryWarnings(list, { path?, availableChannels? })` → `PersonalReminderDeliveryWarning[]` (`PersonalReminderDeliveryWarningReason`) | Без HTTP, запись не блокирует. `NoDeliveryChannel` — нет Push/Email; `ChannelNotConfigured` — Email не настроен у пользователя (`availableChannels` = `(await client.user.notifications.listDeliveryWays()).flatMap((way) => (way.deliveryChannel ? [way.deliveryChannel] : []))`; Push не сверяется — он в списке всегда, независимо от устройств); `IntervalWithoutCron`, `WeekAlternation` — повтор, который сервер у напоминаний не выполняет (пишет приложение; фабрика такой не собирает). **`item-notes/notes-reminders-channels.ts`**. |

Ограничения сервера: cron считается в UTC, часовой пояс не хранится (после смены летнего времени срабатывание в местном
времени сдвигается на час); каждая запись списка пересчитывает `date` повторяющихся напоминаний по cron и уменьшает
`remainingCount` ближайшего повторяющегося на 1; `weeklyCron` у напоминания действует только на одно срабатывание,
`repeatInterval` без cron не повторяется; запись события удаляет напоминания участников раньше старого начала (SDK
восстанавливает их только текущему пользователю); `vibrate` и `locationActivation` только хранятся. MCP: модель и функции — `mcpItemFieldCatalog` (`Recurrence`,
`RecurrenceFrequency`, `RecurrenceWeeks`, `PersonalReminderDescription`, `PersonalReminderDeliveryWarning*`) и
`mcpOperationsFieldCatalog` (`PersonalReminderSdkHelpers`, `CasePatchResult`, `SideStepOutcome`); результат и опции
`bookings.changeOrder` — `mcpBookingFieldCatalog` (`BookingChangeOrderResult`,
`BookingChangeOrderOptions`).

## Учётные транзакции, объявления, отчёты, импорт/экспорт

Машиночитаемые описания методов и используемых enum/value типов: **`mcpOperationsFieldCatalog`** (`AccountingTransactionsSdkMethods`, `AnnouncementsSdkMethods`, `ExportImportSdkMethods`, `ReportsSdkMethods`, **`BlockReasonsSdkMethods`**, **`ContactsCommunicationSdkMethods`**, `ParticipantType`, `ParticipantState`, `AccountingTransactionState`, `ItemViewSortCondition`, …) в **`@torrow/sdk-docs`**.

| Намерение | Куда в SDK | Пример / примечание |
|-----------|------------|---------------------|
| CRUD учётной транзакции, смена **`state`**, баланс, список транзакций | **`client.accountingTransactions`** | **`accounting-transactions-balance.ts`** (`getBalance`), **`accounting-transactions-list.ts`** (`listTransactions` по карте), **`accounting-transactions-subscription-list.ts`** (`listTransactions` по подписке); остальное — **`create`**, **`update`**, **`delete`**, **`updateState`**. **`torrowId`** счёта — только `LoyaltyCard` или `LoyaltyCardSubscription`; `Case` / `Service` / `Resource` не являются счетами. |
| Лента объявлений / смена состояния просмотра | **`client.announcements.list`**, **`updateState`** | **`announcements-list.ts`** (на шлюзе обязательны **`language`** и **`state`/`stateList`**, иначе пусто / 500). |
| Экспорт подграфа, импорт из файла / по **`uniqueName`** | **`client.exportImport.exportSubgraph`**, **`importFromFile`**, **`importByUniqueName`** | **`export-subgraph.ts`**. |
| Сгенерировать отчёт (ссылка / email — в **`GenerateReportReq`**; **`properties.discriminator`** обязателен: `ServiceReportProperties` / …) | **`client.reports.generate`**, **`generateForProfile`** | **`reports-generate.ts`** (temp service → `ServiceReportProperties`). |
| Программы лояльности (CRUD, список, статистика + advanced) | **`client.loyalty.systems`** | **`loyalty-systems-list-personal.ts`**, **`loyalty-systems-search-cards.ts`** (`searchLoyaltyCards` → страница **`ListPage<LoyaltyCardItem>`** `{ items, hasMore }`: любой `take`, по умолчанию 20; «показать ещё» / выгрузка всех карт — `skip + take`, пока `hasMore`), create/CRUD/extended. Участие/группы item-слоя — **`participation/notes-share.ts`**, **`participation/notes-access-flow.ts`**, **`groups/notes-include-exclude.ts`**. |
| Операции программ лояльности по заказу («будет начислено» по программе и продукту) | **`bookingLoyaltyTransactions(resources, { service?, timePeriod? }?)`** → `LoyaltyTransactionProperties[]` (основной вход, без HTTP) | Строка входа `BookingLoyaltyTransactionsResource { resource, amount }`: снимок ресурса (`ResourceItem` или строка `listResources`) и количество. Как детали заказа в приложении Torrow и сервер: почасовой ресурс с длительностью — `длительность записи / duration × значение × amount` (точность «дата» — до суток; без интервала и запись нулевой длины — 0), остальные — `значение × amount`; до 2 знаков; операции одной программы объединяются, значения продукта складываются, ресурсы без операций пропускаются. **`item-loyalty-systems/loyalty-systems-booking-transactions.ts`** (снимки ресурсов), **`booking/via-wizard/loyalty-transactions.ts`** (мастер записи). |
| Карты лояльности (нет `POST /loyaltycards` — только выпуск из системы) | **`client.loyalty.cards`** | **`loyalty-cards-create.ts`**, **`loyalty-cards-deactivate.ts`**, **`loyalty-cards-list-personal.ts`**, **`loyalty-cards-list-subscriptions.ts`** (чтение владельцем), **`loyalty-cards-create-subscription.ts`** (менеджер: `initialSubscription` → выпуск карты), **`loyalty-cards-transactions.ts`**; **`getTimetable`** / **`getTimetableStatistics`**; advanced: participants/group/tags/balance/transactions + subscriptions + access; image URL — `loyalty.cards.storage`. Access-flow — **`participation/notes-access-flow.ts`**. |
| История действий | **`client.actionHistory.list`** | **`action-history-list.ts`** (create/update заметки → list с **`itemIds`** + обязательный **`language`**; также `lmfrom/lmto`, `types`, `states`, … — **`ActionHistoryListQuery`**). |
| Размещения loyalty cards в mind map | **`client.links.list(TorrowObjectType.LoyaltyCard, { kind, parentId })`**; запись пары выводит домен из card ID | **`links/loyalty-cards-links-list-user.ts`**; остальные операции — как у любых `links`. |

## Взаимозависимости намерений

Таблицы выше — «плоский» справочник. Ниже — порядок шагов и зависимости между ними, как в приложении Torrow.

### Запись на услугу → заказ → оплата

**Мастер записи (`client.bookings`)** ведёт порядок сам: хост отвечает на шаг, который вернул `next`, и вызывает
`create`. Это основной путь — см. [руководство](../guides/booking-wizard.md) и раздел «Мастер записи» выше.

**Прямой путь (`client.services` + `client.cases`)** — если шаги ведёт ваш код:

1. **Услуга.** Порядок шагов «дата/время» и «ресурс» задаёт `stepOrder` в данных услуги, а не порядок вызовов в примере.
   Ресурс, известный заранее, проверьте сразу.
2. **Время и ресурсы.** Шаг, который услуга не требует, пропускается. Дальше идут только с выбранным интервалом и
   ресурсами всех обязательных групп.
3. **Поля клиента** — если услуга их требует.
4. **Способ оплаты** — до `createOrder`, если у услуги есть группа оплаты: его ID уходит в `CreateOrderReq`.
5. **`createOrder`.** Гость получает `securityToken` и ID участника: с ними он открывает заказ.
6. **Оплата** — после создания: `cases.get` до появления `paymentUrl` или `getTicketPaymentUrl`. Пример ожидания ссылки —
   `examples/browser/guest-order/`.

| Намерение | Методы | Примеры |
|-----------|--------|---------|
| Данные услуги и шаги | `services.get` | `item-services/services-crud.ts` |
| Ресурсы шага | `getServiceResources*` | `booking/via-order-api/salon.ts` |
| Свободное время | `getCheckInSchedule` с `type: CheckInScheduleType.FreeTimeSlots`; пересчёт — `getReCheckInSchedule` | `booking/via-order-api/personal-master.ts` |
| События и заказы, занятость | `getTimetable`, `getWorkloadInfo` | `item-services/services-user-recurring-timetable.ts` |
| Агрегаты расписания | `getTimetableStatistics` | `item-services/services-timetable-statistics.ts` |

Свободные окна считают только `getCheckInSchedule` и `getReCheckInSchedule`; `getTimetable` читает `TimetableCase[]` — события, заказы и занятость. Не считай пустой `getTimetable` признаком отсутствия свободного времени.

Для повторяемых событий шесть `getTimetable` возвращают исходные строки сервера. После загрузки нужных страниц вызывай `expandRecurringTimetableCases` из SDK; правила cron, недельного правила, отмен, `remainingCount`, виртуальных появлений и пагинации — в [руководстве Timetable](../guides/timetable-recurrence.md). Серия с `createSingleCases: true` сама времени не занимает: его занимают отдельные заказы на 15 ближайших появлений, одно занятие переносят и отменяют его заказом; `createSingleCases: false` и `schedule: null` удаляют все её будущие заказы («Отдельные заказы серии» там же). Права на чтение строк определяет сервер.

**Собрать или изменить расписание** события, ресурса или услуги (`schedule`) — чистые `Schedules`, запись существующими `create` / `patch`: `Schedules.range({ beginning, ending, repeat: Recurrence })` → `ScheduleRange` (интервал и чередование недель разрешены); `Schedules.cancel(begin, end)` → `excludedTimeRanges`; `Schedules.move(from, to)` → `replacedTimeRanges` (сдвигает на `to − from` всё в сутках `[from, from + 24 ч)`, появление на границе суток делится; перенос одного появления его точным началом сдвигает и другие блоки тех же 24 часов); `Schedules.withExceptions(schedule, [...])`; **закончить серию раньше срока** — `cases.patch(seriesId, Schedules.endAfter(schedule, last))`, где `last` — последнее оставляемое появление в исходных границах (подробно — «Как закончить серию» в [руководстве Timetable](../guides/timetable-recurrence.md)); разбор `Schedules.describe(schedule, { timeZone? })` ↔ `fromDescription`. Правило отмены (сервер, приложение и `expandRecurringTimetableCases`): интервал вырезается из появлений — у края сокращает появление, внутри делит на две части (две строки `VirtualOccurrence`), накрывающий убирает; ровно одно появление отменяй его точными исходными границами `cancel(occurrence.beginDate, occurrence.endDate)`. Повтор диапазона — та же модель `Recurrence`, что у напоминаний (у расписаний `Interval` и `weeks` выполняются). MCP: `SchedulesSdkHelpers`, `ScheduleDescription`, `ScheduleExceptionKind`. **`item-cases/cases-schedule-exceptions.ts`**.

### Другие типичные зависимости

- **Mind map:** сначала пара parent↔child — `client.links.attach` (Pinned или User); затем `client.links.list` под тем же `parentId` с `TorrowItemType` детей. Маршрут SDK выводит из ID. Флоу: **`docs/guides/relations.md`**.
- **Исполнитель и заказ на ресурсе:** **`pickOrder`** / **`returnOrder`** — после появления брони в процессе исполнителя; зависит от ролей и бизнес-правил, не от одного только `createOrder`.

## Низкий уровень

| Намерение | Куда в SDK | Пример / примечание |
|-----------|------------|---------------------|
| Вызвать произвольный REST-путь 1:1 | `client.raw.get` / `post` / `put` / `patch` / `delete` | **`raw-personal-list.ts`** (`get`+query); **`raw-client-verbs-demo.ts`** — `get` / `post` / `put` / `delete` на ephemeral note. Пути, параметры (`path`, `query`, `body`) и ответ типизированы по `paths` OpenAPI: шаблон пути + `path`, ответ без дженерика. `patch` есть на `RawClient`, в примерах не демоним (item update = PUT; order PATCH — `services.updateOrder*`). См. **`examples/node/raw/README.md`**. Отдельного `client.http` нет. |

## Элементы (CRUD, списки)

Все item-фасады (`contacts`, `notes`, `contexts`, `calendars`, `cases`, `services`, `resources`,
`loyalty.systems`, `loyalty.cards`) строятся на одной базе: `get`, `list`,
`delete`, `removeFromPersonalList`, `getByUniqueName`, `generateId` одинаковы во всех доменах. Опции записи —
один тип `ItemWriteOptions` (`versionToCheck`, `isNeedAnnouncement`, `profileId`, `securityToken`, `signal`) для
`update`, `patch` и `delete`; `ItemCreateOptions` добавляет `publicityType` и `parentId`, `ItemDeleteOptions` —
необязательные `cascade` и `withPinnedItems` (по умолчанию `false`: `delete(id)` удаляет только сам элемент). `update` всегда
проверяет версию: из `meta.version` прочитанного элемента (`update({ ...item, name })`) или из `versionToCheck`, если тело
собрано без `meta`; расхождение — `VersionConflict`, без версии — `InvalidInput` (`VersionRequired`) до HTTP. Опция, которую
эндпоинт домена не принимает, — `InvalidInput` (`UnsupportedOption`) до HTTP.

`list(query?)` — страница личного списка **`ListPage<TItem>`** `{ items, hasMore }`: `take` — любое целое ≥ 0 (по
умолчанию 20), следующая страница — `skip + take` своего запроса, пока `hasMore`. Страницу больше 30 строк SDK читает
несколькими запросами (предел сервера за запрос). Порядок однозначен у сервера при любом `sort`; без `sort` — элементы
без ручного порядка первыми, затем `personalInfo.order`, при равенстве новые сверху. SDK `sort` не подставляет.
Удалённые элементы приходят только с `includeDeleted: true`; без него страница бывает короче `take`.

Для девяти root-create методов восьми item-доменов публичность задаётся единообразно
через `options.publicityType` (`ItemCreateOptions`; `parentId` не принимает только Context) у Calendar, Contact,
LoyaltySystem, Note, Resource, Service и обоих Case create. Допустимы `Personal`, `PublicWithRequest`,
`PublicAvailable`, `Link`; пропуск отправляет `Personal`. Поле `publicityType` в
предметном body игнорируется, в query не попадает, дополнительных setter/GET/retry
нет. `cases.create` записывает его в корневой item (POST) или во вложенный `caseItem`
оболочки (PUT с напоминаниями). Публичность существующего item меняется только `updatePublicity`;
профильные create и `raw` не получают этот общий options-контракт.

| Намерение | Куда в SDK | Пример / примечание |
|-----------|------------|---------------------|
| Контакты | `client.contacts` | CRUD и личный список — **`01`**, **`10`–`11`**, **`51`–`54`**; **`updateSolutionData`** — **`95`**; участники/группы/теги/доступ/ссылки/блокировка и пр. — методы на **`client.contacts`** (query **`lmfrom`/`lmto`** для **`listParticipants`**). Канонический URL / бренд иконки канала: **`communicationHref`**, **`resolveCommunicationBrand`** (+ optional **`@torrow/sdk-brand-assets`** `brandIconUrl`). |
| Показать / настроить визитку контакта (`visitCard`) | `ContactItem.visitCard` через `client.contacts.create` / `update` | 3 слота (`fields`, `expression`/`value`); SDK нормализует при write. **Не** Профиль учётной записи — см. §«Профиль пользователя» и **`examples/node/profiles/README.md`**. Канон: `@torrow/sdk-docs` (`contactVisitCardFieldDoc`). |
| Конфигурация карточки и персональный порядок контакта | `client.contacts.updateSolutionData`, `client.contacts.updatePersonalSolutionData` | **`contacts-update-solutiondata.ts`**. Чтение и запись — одни имена: `layoutType` — `LayoutType`, `objectType` — `BlockObjectType`; код вне enum читается как `NonImage` / `Note`, wire-коды — только в raw. Product payload: `layoutType`, `viewBlockSettings.blockSettings[]` (`objectType`, `name`, `order`, `filter.tags`), `homeItemIds`, `quickFilterTags`, `metrics` (`yandexMetrics/googleAnalytics/facebookPixel`). |
| Подтверждение канала связи контакта (код на телефон/email, не путать с **`client.auth.sendCode`**) | `client.contacts.sendCommunicationCode`, `client.contacts.verifyCommunicationCode` | OpenAPI: **`POST .../contacts/communication/sendcode`**, **`.../verify`**. MCP: **`ContactsCommunicationSdkMethods`**, схемы **`SendCommunicationCodeReq`**, **`VerifyCommunicationCodeReq`** в **`mcpOperationsFieldCatalog`**. |
| Блокировка / разблокировка элемента (contacts, notes, contexts, resources, services, cases, calendars) | `client.admin.block` / `unblock` (домен — по ID) | `block(itemId, reasonId, { reasonText })`: `reasonId` из `client.reference.blockReasons` обязателен; текст причины SDK шлёт под именем параметра домена (`reasonNote`/`reasonCalendar`/`reasonContext`/`reasonResource`/`reasonService`). **Только администратор Torrow** (обычная сессия → HTTP 403). Пример: **`block-items/block-unblock.ts`** (услуга + заметка). |
| Теги элемента | `client.<domain>.updateTags` (весь список), `addTags` / `removeTags` (только перечисленные, `ItemTagsUpdateResult`) | У `services` / `resources` теги настроек поведения сохраняются; меняют их `updateBehaviorSettings` / `patchBehaviorSettings`. Отсутствие тега настройки во входе `updateTags` его не удаляет. Пример: **`item-notes/notes-tags.ts`**. |
| Добавить и удалить теги одной записью | `client.<domain>.patchTags(id, { add, remove })` → `ItemTagsUpdateResult` | Одна запись с версией чтения; тег в `add` и `remove` — `InvalidInput` (`ItemTagsProblemCode.AddRemoveConflict`); тег настройки поведения у `services` / `resources` — `InvalidInput` (`BehaviorSettingsTag`, `problems[].path` — `add[i]` / `remove[i]`). Пример: **`item-notes/notes-tags.ts`**. |
| Отличить тег настройки поведения от остальных | `isServiceBehaviorSettingsTag(tag)`, `isResourceBehaviorSettingsTag(tag)` | Те же признаки, по которым методы тегов отклоняют тег; `tags` услуги и ресурса — полный список, скрывать теги настроек при показе — задача клиента. |
| Значение и категория тега | `parseItemTag(tag)` → `ItemTagParts { value, category? }`; признак — `isCategoryTag(tag)` | Соглашение `<значение>:<категория>` (`Москва:Город`); деление по последнему двоеточию, без потерь. |
| Настройки услуги или ресурса по списку тегов (поиск, вложенные модели заказа) | `parseServiceBehaviorSettings(tags)`, `parseResourceBehaviorSettings(tags)` → `BehaviorSettingsParseResult` | Те же `settings` / `problems`, что у `getBehaviorSettings`, без сети. |
| Справочник причин блокировки | `client.reference.blockReasons` | **Только администратор Torrow**. **`block-items/block-reason-list.ts`** (`list` / `get`). MCP: **`BlockReasonsSdkMethods`**, **`BlockReason`**. |
| Настройки отзывов на элементе (`FeedbackOptions.feedbackType`: None / Message / Score) | `client.services.updateFeedbackOptions` (то же на notes/contacts/cases/…) | В приложении — настройки отзывов на карточке элемента. Пример: **`feedback/feedback-options.ts`**. |
| Отзыв пользователя с оценкой / текстом (как в приложении Torrow) | `client.feedback.updateUserFeedback` / `getUserFeedback` / `deleteUserFeedback` / `listFeedbacks` | Сначала `updateFeedbackOptions` → Score или Message. Примеры: **`feedback/feedback-user-score.ts`**, **`feedback/feedback-user-message.ts`**. |
| Сообщения / ответы в ветке отзывов | `client.feedback.replyToFeedback` / `listFeedbackReplies` / `updateFeedback` / `deleteFeedback` (корень — `updateUserFeedback`) | Reply — ветка обсуждения отзыва. `createFeedback` только при `feedbackType: FeedbackType.Discussion`. Пример: **`feedback/feedback-message-thread.ts`**. |
| API keys | `client.apiKeys` | `list` / `create` / `delete`. **`CreateApiKeyResponse.key`** — секрет, один раз; не логировать. Вызов API ключом — `new TorrowClient({ apiKey })` (Bearer `tk_…`, без refresh). Примеры: **`api-keys/api-keys-list.ts`**, **`api-keys/api-keys-create-delete.ts`**. MCP: **`ApiKeysSdkMethods`**, **`ApiKeyInfo`**, **`CreateApiKeyRequest`**, **`CreateApiKeyResponse`**. |
| Заметки (Html / Markdown / Text) | `client.notes` | **`notes-crud-markdown.ts`** — Markdown CRUD с точной проверкой исходника; **`notes-crud.ts`** — Html CRUD. Публичные типы и запись допускают только эти три формата; остальные серверные строки читаются как Text без преобразования data/вложений. Неверная запись отклоняется до HTTP, включая raw; нормализованный Text может сохраняться при update/patch. **`notes-create.ts`**, **`notes-list-personal.ts`**, **`notes-update-solutiondata.ts`**. Вложения (presigned): текст — **`notes-file-text-urls.ts`**, картинка — **`notes-file-image-urls.ts`**. |
| Участие (share / requestAccess / grant / links) — общий item-слой | `client.notes.share`, `saveToMindMap`, `revokeOffer`, `requestAccess`, `grantAccess`, `declineAccess`, `generateSecurityToken`, `getShortUrl`, `sendLink`, … | Подробно: **`docs/guides/participation.md`**. Примеры: **`participation/notes-share.ts`**, **`participation/notes-access-flow.ts`**; §4 ссылки: **`notes-short-url.ts`**, **`notes-send-link.ts`**, Reader **`notes-reader-link.ts`**, Owner control **`notes-control-link.ts`** (peer OTP: **`TORROW_PEER_AUTH_ACCOUNT_*`**, файл: **`TORROW_PEER_TOKEN_FILE`**). Placement User/Pinned и группы — **`docs/guides/relations.md`**, не этот ряд. Короткая ссылка → полный URL: `client.search.resolveShortUrl`. |
| Группы (setGroup / include / exclude) — ACL / членство | `client.notes.setGroup` (item-слой); членство — `client.groups.include`, `exclude`, `update`; `listGroups` — **группы родителя для include**, не члены (сортировка — `ItemViewSortCondition`, у `loyalty.systems` — `ItemSortCondition`, у `loyalty.cards` метода нет); члены — `client.search.notes({ groupIds })` (страница `{ items, hasMore }`) | Флоу: **`docs/guides/relations.md`** (§ Groups). Канон search: **`groups/notes-include-exclude.ts`**. Facade: **`groups/groups-include.ts`**, attach: **`groups/groups-attach-then-include.ts`**. |
| Контексты | `client.contexts` | **`contexts-crud.ts`**, **`contexts-create.ts`**, **`contexts-list-personal.ts`**, **`contexts-update-solutiondata.ts`**. |
| Ресурсы (API domain Resource) | `client.resources` | Связь с услугой при создании/полном обновлении: локальный `ResourceBuilder` + `create/update`, пример **`item-services/service-create-with-resources.ts`**. Для адресной пары существующего непустого списка: `upsertServiceLink/removeServiceLink`, пример **`item-resources/resource-service-link.ts`**. Условие адресной записи: Service не меняется в течение вызова; CAS защищает Resource, проверка Service не атомарна с его записью. Первый/последний элемент списка не поддержан. CRUD: **`resource-items-crud.ts`**; расписание: **`resource-items-get-timetable.ts`**; ресурсы в реальном заказе — **`booking/via-order-api/*.ts`**. |
| Услуги | `client.services`; локально `ServiceBuilder`, `getServiceType` | Конфигуратор сценариев: **`docs/guides/order-service-configuration.md`**. Создание с группами ресурсов: **`item-services/service-create-with-resources.ts`**; `ServiceBuilder` согласует шаги без HTTP. Сквозные заказы — **`booking/via-order-api/*.ts`**. |
| События (`cases`, **`CaseItem`**) | `client.cases` | **`cases-crud.ts`**, **`cases-create-item.ts`**, **`cases-create-with-options.ts`**, **`cases-list-personal.ts`**, **`cases-update-solutiondata.ts`**. SDK формирует `visitCard` при создании и восстанавливает при update/patch; предметные входы и чтение её не показывают. `applyJsonPatch` отклоняет операции по исходным полям карточки. Заказ после создания перечитывается и проверяется в **`booking/via-order-api/*.ts`**. |
| Календари | `client.calendars` | **`calendars-crud.ts`**, **`calendars-create.ts`**, **`calendars-list-personal.ts`**, **`calendars-update-solutiondata.ts`**, **`calendars-include-case.ts`** (`includeCase`), **`calendars-get-timetable.ts`**, **`calendars-timetable-statistics.ts`**. |

## Связи и mind map

Флоу (User / Pinned / pin / groups): **`docs/guides/relations.md`**. Индекс примеров: **`examples/node/links/README.md`**.

`client.links.list` принимает семантический `TorrowItemType` детей (подмножество `TorrowObjectType`: `TorrowObjectType.Note`, `TorrowObjectType.Contact`, …), остальные методы выводят REST-домен из ID. Runtime-проверка — `isTorrowItemType`; по ID — `getTorrowObjectTypeFromTorrowId` и `getTorrowItemTypeFromTorrowId`. Сортировку задаёт `ItemViewSortCondition` (`isItemViewSortCondition`).

| Намерение | Куда в SDK | Пример / примечание |
|-----------|------------|---------------------|
| **Pinned link** (прикрепить к родителю) | `client.links.attach({ parentId, childId, kind: PlacementKind.Pinned, alias?, tags?, order? })` | **`links/links-pinned-attach-detach.ts`**. |
| **User link** (личная ветка) | `client.links.attach({ …, kind: PlacementKind.User })`; принять приглашение / сохранить по ссылке — `client.<домен>.saveToMindMap` | **`links/links-user-attach-detach.ts`**. Placement-only `attach` не вызывает participation. |
| Прочитать одну пару | `client.links.get(parentId, childId, kind)` | GET 404 не доказывает отсутствие связи. |
| Список детей под родителем / все личные | `client.links.list(childType, { kind, parentId?, … })` | **`links/links-list-user-root.ts`**. Pinned и `tags` без `parentId` — `InvalidInput`. |
| Убрать pinned / user link | `client.links.detach(parentId, childId, kind)` | В примерах attach/detach. |
| Порядок детей | `client.links.reorder(parentId, kind, [{ childId, order }])` | **`links/links-reorder.ts`**. |
| Свойства существующей пары | `client.links.update(...)` | Pinned alias/tags/order; User — только order. **`links/links-update.ts`**. |
| Pin / Unpin (User↔Pinned) | `client.links.pin` / `unpin` | **`links/links-pin-unpin.ts`**. Для контактов у unpin другой сегмент пути — внутри SDK. |
| Включить / исключить из **групп** | `client.groups.include` / `exclude` / `update` | Search-канон: **`groups/notes-include-exclude.ts`**. Facade: **`groups/groups-include.ts`**, **`groups/groups-exclude.ts`**. Attach+group: **`groups/groups-attach-then-include.ts`**. |

Структурированные описания MCP: **`mcpRelationFieldCatalog`** (`LinksSdkMethods`, `GroupsSdkMethods`, `LinkType`, схемы связей).

## Профиль пользователя (User)

**Профиль** — `ContactItem` с `profileType: ProfileType.MyProfile`, на учётке через `/api/v1/user/profiles` (`client.user.profiles.*`). Id профиля = id контакта. Участие в элементах — через `profileId` / `personalInfo.profileId` (см. **`docs/guides/participation.md`**). Примеры и антипаттерны: **`examples/node/profiles/README.md`**.

**Не путать:** поле **`visitCard`** (3 слота отображения на любом контакте, `client.contacts.*`) ≠ Профиль; в приложении Torrow «визитка» часто означает Профиль. Канон слотов — `@torrow/sdk-docs` (`contactVisitCardFieldDoc`).

Методы `client.user.profiles` — [sdk-methods.md](sdk-methods.md#clientuserprofiles); примеры и защитные проверки `delete` / `setDefault` / `getDefault` — **`examples/node/profiles/README.md`**.

## User API (`/api/v1/user/*`)

Методы `client.user.*` (устройства, способы уведомлений, аккаунты, календари, настройки, `count`, `getLoyaltyCard`) — [sdk-methods.md](sdk-methods.md); примеры — **`examples/node/user/`**. Ниже — сценарии из нескольких шагов.

| Намерение | Куда в SDK | Пример / примечание |
|-----------|------------|---------------------|
| Регистрация пользователя (учётная запись есть, пользователя нет) | Сигнал — статус сессии **`TokenSessionStatus.RegistrationRequired`** (по claim `userid`, без сети; без sdk-auth — `readAccessTokenIdentity(accessToken)`) → **`session.registerUser(input)`**; одним вызовом входа — **`loginWithOtp` / `loginWithLink` + `onRegistrationRequired`** (`Register` с `input` или `Decline` → `RegistrationDeclined`); без sdk-auth — **`client.user.register(input)`** (токены не обновляет). Согласие `agreement: { accepted: true }` обязательно; язык → `ru`/`en`/`es`/`zh` (`normalizeRegistrationLanguage`), часовой пояс по языку; атрибуция — `readRegistrationAttribution(url)`. `ACCOUNT_ALREADY_HAS_USER` → `AlreadyRegistered`; пустые профили → `InvalidState` / `RegistrationIncomplete`. | **`auth/functional/decline-registration.ts`** (колбэк, самодостаточный); **`auth/object/register-user.ts`** — создаёт пользователя и **не удаляет** его; очистка — **`auth/functional/delete-registered-user.ts`**; при записи на услугу — **`booking/via-wizard/register-on-booking.ts`**. Флоу: **`docs/guides/auth.md`** §7. |
| Добавить способ входа (телефон / email) | **`session.addAccount({ account, onCodeSent, getCode })`** одним вызовом или **`session.createAddAccountFlow()`** по шагам: `start({ account })` → сериализуемый `AddAccountChallenge` → `complete({ challenge, code })`; код уходит на добавляемый адрес. Отказы — домен `Account`: `AccountTaken`, `AccountLimitReached`, `AccountBlocked`. Telegram / MAX — бот, SDK отклоняет | флоу — `docs/guides/auth.md` §9 «Пользователь ≠ учётная запись». |
| Отвязать способ входа (учётную запись) / «сменить email» | **`client.user.accounts.delete({ accountType, accountName })`** — без кода, по токену или ключу интеграции; отказы — домен `Account`: `LastAccount`, `AccountAlreadyRemoved`, `NotOwnAccount`. «Сменить» = добавить новую + отвязать старую. Отвязка учётной записи текущего входа ломает её refresh. Не путать с удалением пользователя («удалить аккаунт» в UI) | флоу — `docs/guides/auth.md` §9 «Пользователь ≠ учётная запись». |
| Удаление пользователя («удалить личный кабинет») / place | **`session.deleteUser({ onCodeSent, getCode })`** одним вызовом или **`session.createDeleteUserFlow()`** по шагам (`start` → сериализуемый challenge → `complete`); удаляет **все** учётные записи и пользователя, затем закрывает сессию. Хосту по ключу интеграции — мастер **`TorrowAuth.createDeleteUserWizard({ client })`**. Низкоуровнево — `client.user.initDelete` / `completeDelete` (выход и классификация ошибок — на приложении); `updatePlace` | **`auth/object/register-and-delete.ts`** (по шагам), **`auth/functional/delete-registered-user.ts`** (одним вызовом; порядок — `examples/node/auth/README.md` §«Регистрация и очистка»); флоу — `docs/guides/auth.md` §9; `updatePlace` — без примера. |
| Вход, регистрация, удаление пользователя и добавление учётной записи для хоста без сессии (MCP, агент) | **`TorrowAuth.createLoginWizard`** / **`createDeleteUserWizard`**: `start` → шаг (`status` / `kind` / `detail`, без секретов) → `next(state, input)`; состояние — JSON-секрет у хоста. Завершённый вход → `openSession(state)` или `takeTokens(state)`; удаление — `createDeleteUserWizard({ client })` на клиенте хоста (ключ интеграции или клиент сессии), `start()`, состояние без секретов; добавление учётной записи — **`createAddAccountWizard({ client })`**, `start({ account })`. | **`auth/wizard/*`**; флоу — `docs/guides/auth.md` §10. |

## Настройки пользователя (User Settings)

| Намерение | Куда в SDK | Пример / примечание |
|-----------|------------|---------------------|
| Язык ответов и уведомлений сервера (тексты ошибок, названия продуктов, письма с кодом) | **`new TorrowClient({ language })`**, один вызов — **`client.withLanguage(language)`**; сессия `@torrow/sdk-auth` — `language` в опциях | Что зависит от языка и что нет — [docs/guides/request-language.md](../guides/request-language.md) |
| Язык и часовой пояс аккаунта (общие для всех устройств) | **`client.user.preferences.get()`** → `UserPreferences` (`language`, `timeZone`, `timeZoneAuto`); **`client.user.preferences.update({ language?, timeZone?, timeZoneAuto? })`** — меняет только заданные поля | **`user/user-preferences-get-update.ts`**. Язык аккаунта → язык запросов: `TorrowClientConfig.language` / `client.withLanguage(language)`. Не путать с `client.user.settings` — произвольный JSON приложения |

Структурированные описания DTO и enums для этого слоя: `UserSettingsInfo`, `SolutionData`, `BlockInfo`, `UsageCondition`, `UsageType`, `UsageConditionType`, `ViewBlockSettings`, `BlockSettings`, `Filter`, `Metrics` — в `mcpOperationsFieldCatalog`.
Для персональных и delivery-настроек также доступны описания: `PersonalSolutionData`, `NotificationProperties`, `UserDeliveryWay`, `DeviceSettingsInfo`.

## Что остаётся в приложении

Полный **OAuth/OIDC UI**, **PKCE**, **безопасное хранение** refresh, богатый **`deviceInfo`**, логирование, кэш — **вне SDK**. Эталоны: **`docs/guides/auth.md`** + **`examples/node/auth/`** (OTP, refresh+`deviceInfo`, 401-retry, Telegram session).


## Настройки поведения услуги

Использовать `client.services.getBehaviorSettings(id)` (и `client.resources.*` с тем же API) →
`BehaviorSettingsState { itemId, version, settings, problems }`.
`patchBehaviorSettings(id, fields, { versionToCheck })` сохраняет пропущенные поля;
`updateBehaviorSettings(id, settings, { versionToCheck })` очищает отсутствующие поля. Результат —
`BehaviorSettingsWriteResult` (+ `changed`). Проверка версии всегда: versionToCheck либо версия внутреннего GET;
no-op не пишет и readback не делает.
Настройки сразу при создании или полном обновлении — `behaviorSettings` в теле `services.create` / `update`
(`resources.*` — так же): SDK пишет их второй записью `PUT …/tags` (у `update` — только при изменении настроек),
результат несёт итоговую версию; сбой второй записи — `effects` `ItemWriteEffectStep` (`WriteItem: Applied` с ID
элемента в `itemId` шага): элемент не создавать повторно, дописать настройки `updateBehaviorSettings`. Пример:
**`booking/via-wizard/cancel-deadline.ts`**.
Срок ссылки онлайн-оплаты — `paymentLinkLifetimeSeconds` (тег `<sec>:payment_redirect_timeout_sec`): заменяет срок
сервера (не меньше 48 ч) без минимума у Tinkoff, Сбербанка, Альфа-Банка, Уралсиба, PayKeeper, Prodamus, QiwiP2P;
неоплаченная в срок ссылка даёт билет `Canceled` и `orderStatus` заказа `PaymentFailed` (сервер узнаёт не сразу — по
уведомлению провайдера или при проверке платежа; вживую с Tinkoff — через 10 мин); срок в билете (`paymentExpirationDate`) настройку не учитывает.
Потребитель не обрабатывает внутреннее представление. Полный контракт:
[BehaviorSettings](../guides/service-behavior-settings.md).
Отказы: TorrowSdkError, detail BehaviorSettings, локальные operation/failureAt. Remote/Write effect отделяет NotApplied, Applied и Unknown; category или отсутствие effects не доказывают отсутствие изменений. У услуги и ресурса один алгоритм: GET → один CAS PUT /tags, без readback; потеря ответа PUT — effect Unknown.

## Частичное обновление полей item

Намерение «изменить несколько полей, сохранив остальные» → `client.<domain>.patch(itemId, fields, {versionToCheck?,signal?})`. Метод есть у доменов из таблицы, универсального `patch` нет.

| Домен | Тип входа | Runnable пример |
|---|---|---|
| `contexts` | `ContextItemPatch` | `examples/node/item-contexts/contexts-patch.ts` |
| `contacts` (включая профильный Contact) | `ContactItemPatch` | `examples/node/item-contacts/contacts-patch.ts` |
| `notes` | `NoteItemPatch` | `examples/node/item-notes/notes-patch.ts` |
| `calendars` | `CalendarItemPatch` | `examples/node/item-calendars/calendars-patch.ts` |
| `services` | `ServiceItemPatch` | `examples/node/item-services/services-patch.ts`, `services-patch-price.ts` |
| `resources` | `ResourceItemPatch` | `examples/node/item-resources/resource-items-patch.ts` |
| `cases` | `CaseItemPatch` | `examples/node/item-cases/cases-patch.ts` |
| `loyalty.systems` | `LoyaltySystemItemPatch` | `examples/node/item-loyalty-systems/loyalty-systems-patch.ts` |
| `loyalty.cards` | `LoyaltyCardItemPatch` | `examples/node/item-loyalty-cards/loyalty-cards-patch.ts` |

GET проверяет точный канонический ID, Full, UpdateItem, обязательное название и версию всего item; максимум один PUT всегда с CAS, announcement выключен. Внешняя `versionToCheck` проверяется до no-op; иначе CAS берёт внутреннюю GET-версию. Результат `{itemId,item,changed}` содержит реальный ACK либо GET/no-op, версия только `item.meta.version`. Нет retry/readback; после Unknown приложение отдельно читает состояние и решает о продолжении.

Разрешённые поля/очистка и специализированные операции описаны в JSDoc типа входа (`*ItemPatch`). Вложенные объекты/массивы заменяются целиком, системные/социальные поля не записываются через patch. Исключение — `checkinPermission` в `services.patch` и `cases.patch`: непереданная настройка (`userAccessLevel` / `consumerMinTimeSecBetweenCasesInService`) сохраняется, `null` снимает; `create` / `update` ничего не подставляют — без `userAccessLevel` сервер сохранит `Authenticated`. Service/Resource/Case принимают `priceInfo` и переиспользуют общий технический адаптер цены без расчётов SDK; корневой alias `priceProperties` исключён. `numeratorInfo` Service/LoyaltySystem только create/read. `loyalty.cards.patch`: контракт содержит восемь root-полей и только существующие subscriptionId; cardNumber назначается сервером, читается, но исключается из SDK update/patch и PUT тела. Name/image производные, выпуск и баланс отдельно.

### Аватар элемента

Модель и термины: глоссарий **`packages/sdk-client/GLOSSARY.md`** «Файлы и аватар элемента».

- **Модель первой картинки.** Аватар (`image`) — первая картинка набора файлов элемента: фотографии
  контакта (`photos`), вложения заметки (`files`, картинка по расширению имени, без MIME), у остальных
  доменов — единственный файл аватара. Без картинок аватара нет. У контакта и заметки `image` — отдельная
  копия первой картинки (файл списка остаётся оригиналом); у контекста аватар — его иконка (SVG из
  `buildContextIconSvgBytes`).
- **Основной путь — `client.<domain>.prepareAndUploadFiles(id, entries, options?)`** в восьми доменах (`contacts`,
  `notes`, `contexts`, `resources`, `services`, `cases`, `calendars`, `loyalty.systems`). Метод загружает
  новые файлы и возвращает фрагмент для `create` / `patch`, сам элемент не меняет. `entries` — **весь**
  желаемый набор: новый файл (`FileUploadSource`), прикреплённый `FileInfo` из `current`, `[]` / `null` —
  снять. Для `create` вызывать без `current`, для `patch` — с `{ current }` (свежий `get`).
  Контакт: `avatarSource` — обрезанные байты аватара, оригинал остаётся в `photos`. Сжатие — хук
  `avatarTransform` вызывающего кода (встроенного кодека нет; образцы — README заметок).
- **Поставить / заменить / снять:** `prepareAndUploadFiles(id, src)` → `create({ id, ...fragment })`;
  `prepareAndUploadFiles(id, [src, ...rest], { current })` → `patch(id, fragment)`;
  `prepareAndUploadFiles(id, null, { current })` → `patch` (`image: null`, у контакта и заметки и пустой список).
  Отдельного `setAvatar` / `updateImageId` нет.
- **Загрузка клиентом по URL — `client.<domain>.prepareFileUploadUrls(id, entries, options?)`** в тех же восьми
  доменах: те же правила набора, но без байтов в SDK. Новый файл — описание `FileUploadDescriptor`
  (`fileName`, `contentType?`, `fileSize?`, `clientKey?`), свой аватар — `options.avatar`. Результат
  `{ uploads, fragment, expiresAt }`: клиент выполняет каждый PUT (`request.url`, `request.headers`, без
  `Authorization`; `Copy` — сначала скачать прикреплённый файл по `copyFrom.url`) и только затем передаёт
  `fragment` в `create` / `patch`, иначе сервер отклоняет запись целиком (`FileNotChecked`, HTTP 500, ничего не
  создаётся). Истёкший URL перевыпускает `storage.get*PutUrl(itemId, fileId, { fileName })`. Для MCP: агент
  загружает файлы сам, через MCP проходят только URL и id. Примеры: **`notes-file-upload-urls.ts`**,
  **`contacts-file-upload-urls.ts`**, **`services-file-upload-urls.ts`**.
- **Низкоуровневый путь — `client.<domain>.storage`:** один метод — один эндпоинт (`generateFileId`,
  `get*PutUrl`, `upload*`, `get*Info`). Нужен для картинок вне модели аватара (шаблон
  `initialSubscription.image` — `loyalty.systems.storage.uploadImage`; картинка подписки карты —
  `loyalty.cards.storage.uploadSubscriptionImage`) и для чтения метаданных.
  Примеры `*-storage-*` показывают именно эти эндпоинты. Сигнатуры единообразны: первый аргумент — `itemId`,
  выбранный файл — позиционный (`getFileInfo(itemId, fileId)`, `getPhotoInfo(itemId, photoId)`), необязательное
  — в последнем объекте опций (`get*PutUrl(itemId, fileId, { fileName?, fileSize?, signal? })`).
- **Гостевой `securityToken` в файлах — только у контакта:** его принимают `image/puturl` и `photo/puturl`
  контакта, поэтому поле есть лишь в `contacts.prepareAndUploadFiles` (`ContactPrepareAndUploadFilesOptions`) и
  `contacts.storage.uploadImage` / `uploadPhoto` / `getImagePutUrl` / `getPhotoPutUrl`
  (`ContactStorageUploadOptions`, `ContactFilePutUrlOptions`). У остальных доменов его нет в типах опций.
- **Права на загрузку, все домены:** puturl на существующий элемент выдаётся только с правом на
  его изменение (`UpdateItem`) — пользователю или, у контакта, по токену; права чтения мало. На ещё не созданный
  элемент (загрузка до create) — только со входом: пользователь или JWT аккаунта без пользователя (регистрация с
  фото); токен без входа прав не даёт. Без `Authorization` puturl всех доменов, кроме contacts, — HTTP 401
  `AuthenticationRequired`; у contacts без входа и без подходящего токена, а со входом без права — `AccessDenied`.
  SDK права до запроса не проверяет. Скачивание (`get*Info`) не изменилось.
- **Карта лояльности — аватар:** аватар карты — аватар её программы (сервер не записывает `image` карты
  через create/update и при чтении показывает картинку программы). У `client.loyalty.cards` нет
  `prepareAndUploadFiles` и записи аватара. Сменить аватар карт — `loyalty.systems.prepareAndUploadFiles(systemId, …)` →
  `loyalty.systems.patch`.
- **Карта лояльности — картинки подписок:** шаблон задаётся в программе (`initialSubscription.image`:
  `loyalty.systems.storage.uploadImage(systemId)` → `create` / `patch` программы). При выпуске подписка карты
  получает **тот же общий файл** программы; `loyalty.cards.createSubscription` картинку не принимает. У
  существующей подписки карты картинку можно заменить: `loyalty.cards.storage.uploadSubscriptionImage(cardId, src)`
  (puturl **карты**) → `loyalty.cards.patch(cardId, { subscriptions })` с полным списком подписок; снять —
  `image: null`. Файл программы сервер к карте не прикрепит (`FileNotChecked`). Право `UpdateItem`
  (владелец, менеджер программы), держатель карты не может. Старый собственный файл подписки сервер удаляет,
  общий файл шаблона — нет; смена шаблона у программы уже выпущенные карты не меняет. Пример:
  **`loyalty-cards-patch-images.ts`**.
- **Чужой файл:** `FileInfo` другого элемента передать нельзя — скачать байты и передать как новый файл.
- **Непривязанные файлы:** файл, загруженный перед неудачным `create` / `patch`, остаётся в хранилище;
  SDK и сервер его не удаляют, retry и очистки в SDK нет.

Примеры: **`contacts-avatar.ts`**, **`notes-avatar.ts`**, `*-create-extended.ts` доменов без списка
(создать → заменить → снять), **`contexts-create.ts`** (иконка), **`loyalty-systems-create-extended.ts`**
(аватар программы виден на карте). MCP: **`SingleFilePrepareAndUploadFilesSdkMethods`**, **`NotePrepareAndUploadFilesSdkMethods`**,
**`ContactPrepareAndUploadFilesSdkMethods`**, **`ItemStorageFacetSdkMethods`** и подклассы.

### Метаданные необязательного аватара, вложения, фотографии и изображения подписки

`storage.getImageInfo` всех девяти item-фасадов возвращает `FileInfo | null`.
Сначала читается свежая доступная Full-карточка без связанных данных: отсутствие
image даёт штатный null за один GET. В восьми обычных image-доменах наличие приводит
к metadata GET (два GET всего). Исключение — `loyalty.cards.storage.getImageInfo`: отображаемый
`card.image`, в том числе унаследованный от программы, возвращается из самой
Full-карточки за один GET; card image/info может описывать другой собственный файл.
Необходимо
сузить nullable результат перед обращением к полям. Требуется доступ к самой
Full-карточке; metadata-only доступ этого не заменяет. Ошибки HTTP, прав и
повреждённых данных сохраняются. `raw` позволяет прямой metadata
GET без предварительного чтения. Пример: `notes-storage-image-info-optional.ts`.

`client.notes.storage.getFileInfo(noteId, fileId, {signal?})` выбирает только вложение из
`files`; `client.contacts.storage.getPhotoInfo(contactId, photoId, {signal?})` — только
фотографию из `photos`. `fileId` и `photoId` обязательны; фото не выбирается из
аватара или первого элемента коллекции. Оба метода возвращают `FileInfo | null`
по тем же правилам Full и 1/2 GET. Отсутствие выбранного ID в достоверной полной
коллекции — null; повреждённая коллекция и отказ metadata endpoint — ошибки.
Read-only примеры: `notes-storage-file-info.ts` и `contacts-storage-photo-info.ts`.

`client.loyalty.cards.storage.getSubscriptionImageInfo(cardId, subscriptionId, {signal?})`
выбирает `subscriptions[].image` по обязательному `subscriptionId`.
`client.loyalty.systems.storage.getInitialSubscriptionImageInfo(systemId, {signal?})`
читает только `initialSubscription.image`. Оба возвращают `FileInfo | null` из
одного свежего Full-снимка. Подписка не выбирается по `FileInfo.id` и не заменяется
основным аватаром; повреждённая или неоднозначная коллекция остаётся ошибкой.

`refreshUrl` сохраняет серверное значение и может вести на неверную файловую область.
Для обновления metadata повторить нужный типизированный getter, не следовать этой
ссылке. Getters не скачивают байты и не обещают пригодность/неистечение URL.
Несколько вызовов дают независимые снимки, общего snapshot нет.

Примеры одного метода: [аватар карты](../../examples/node/item-loyalty-cards/loyalty-cards-storage-image-info.ts),
[подписка карты](../../examples/node/item-loyalty-cards/loyalty-cards-storage-subscription-image-info.ts),
[начальная подписка программы](../../examples/node/item-loyalty-systems/loyalty-systems-storage-initial-subscription-image-info.ts).
Каждый пример сам создаёт временные данные и проверяет null, выбранное изображение
и скачанные байты; ручная подстановка ID не требуется. Эти примеры изменяют данные
при запуске и очищают только свои подтверждённые элементы.
[Сквозной сценарий с временными элементами](../../examples/node/item-loyalty-cards/loyalty-cards-storage-images-read.ts)
создаёт программу и карту, показывает отсутствие до загрузки, проверяет четыре
области изображений и скачанные байты, затем удаляет подтверждённые элементы.
[Создание программы](../../examples/node/item-loyalty-systems/loyalty-systems-create-extended.ts)
и [выпуск карты с подпиской](../../examples/node/item-loyalty-cards/loyalty-cards-create-subscription.ts)
используют разные assets аватара/подписки и явно сравнивают скачанные байты.
Сквозной сценарий и последние два примера изменяют серверные данные при ручном запуске; подготовка
кода примера не означает, что он уже прошёл live-приёмку.
