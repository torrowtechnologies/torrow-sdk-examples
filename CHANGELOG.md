# Изменения

Версия примеров совпадает с версией пакетов `@torrow/sdk-*`.

## 0.86.0 — 2026-12-30

### Added

- `ApiErrorName.InvalidClient` (`INVALID_CLIENT`) — сервер не принял ключ приложения: неизвестный `clientId` или неверный
  `clientSecret` в `appCredentials`. Узнавайте отказ по `error.http?.apiErrorName`: категория зависит от статуса, новая версия
  сервера отвечает 400 (`HttpFailure`) вместо 500 (`ServerFailure`). Повтор и новый вход не помогут, исправьте ключ; токены
  сессии при таком отказе остаются.
- **`resources.upsertServiceLink` добавляет ресурсу первую связь с услугой, `resources.removeServiceLink` снимает последнюю.**
  Раньше оба метода отказывали, и первую связь приходилось записывать полной заменой ресурса. Снятие связи у ресурса без
  услуг возвращает `changed: false` без записи.
- `ResourceServiceLinkProblemCode` — почему `resources.upsertServiceLink` не принял группу услуги: её нет в услуге
  (`ResourceGroupNotFound`) или её `usageType` не совпадает с ресурсом (`UsageTypeMismatch`). Код — в `problems[0].code`.
- `ServiceConfigurationViolationCode.ResourceIdListNotAllowed` — у группы аренды, продажи или спецификации задан
  `resourceIdList`.

### Changed

- **`services.create`, `services.patch` с `resourceGroupList` и `ServiceBuilder.create(...).build()` отклоняют непустой
  `resourceIdList` у группы аренды, продажи и спецификации** (группа без `usageType` — спецификация): `InvalidInput` до
  записи. Сервер такой список хранит, но ресурсы он не привязывает, и запись на них отклоняется. Уберите список и привяжите
  каждый ресурс через `resources.upsertServiceLink`. Если вы передаёте в `patch` прочитанные группы, уберите список и у них.
  Группы оплаты и билетов, `patch` других полей, `setPaymentResources` и `update` работают как прежде.
- `resources.upsertServiceLink` и `resources.removeServiceLink` больше не отвечают `InsufficientData`, если у ресурса нет
  связей с услугами.
- `resources.upsertServiceLink` с группой, которой нет в услуге, отвечает `InvalidInput` вместо `InsufficientData`.

### Fixed

- `resources.upsertServiceLink` при добавлении новой связи отвечал `InvalidResponse` с неизвестным исходом, хотя сервер её
  сохранял: незаданные `sortIndex` и `usageAmount` сервер возвращает как `null`. Теперь связь подтверждается.

## 0.85.0 — 2026-12-29

### Added

- `Schedules.endAfter(schedule, last)` — закончить серию раньше срока: прошедшие появления сохраняются, следующие исчезают и
  освобождают время. Результат `{ schedule, beginDate, endDate }` передайте в `cases.patch` целиком: даты события уже
  охватывают все оставшиеся появления, в том числе перенесённые. Запросов функция не выполняет. Типы —
  `ScheduleLastOccurrence` и `ScheduleEndResult` из `@torrow/sdk-client/builders`.
- `ApiErrorName.ItemAlreadyExists` (`ITEM_ALREADY_EXISTS`) — элемент с переданным при создании `id` уже есть. Категория —
  `Conflict`: прочитайте элемент по этому `id`, прежде чем создавать с новым.
- `ApiErrorName.ItemDeleted` (`ITEM_IS_READONLY`) — элемент удалён, изменить его нельзя.
- `singleCasesCreatedUntil` у `CaseItem` и строки `TimetableCase` (только чтение) — до какого места расписания сервер уже
  создал отдельные заказы серии. `expandRecurringTimetableCases` учитывает дату сам.
- Потерянный ответ `cases.create` можно повторить: с тем же `id` и телом сервер вернёт сохранённое событие, второго не будет.

### Changed

- **Отказ сервера в токене — `AuthenticationRequired`** (был `ServerFailure`). Это `ApiErrorName.TokenRequestValidationError`:
  refresh-токен отозван, истёк или выдан другому приложению. Если вы узнавали такой отказ по `ServerFailure` или статусу 500,
  сравнивайте категорию: новая версия сервера отвечает на него 400. Если вы сами опрашиваете `client.auth.requestToken` при входе
  по ссылке, эта же категория приходит, пока пользователь не подтвердил вход: продолжайте опрос, если в `serverError.message` есть
  «session is not ready». `TorrowAuth.loginWithLink` работает как прежде.
- **Запись в удалённый элемент — `InvalidState`** (был `ServerFailure`), имя — `ApiErrorName.ItemDeleted`. Не повторяйте её, уберите
  элемент с экрана.
- **Refresh с HTTP 400 больше не стирает токены,** если сервер не отклонил сам токен: такой ответ даёт прокси, который не передал
  заголовок приложения. Статус сессии — `Reconnecting`, если access истёк, иначе прежний. Токены стираются только при категории
  `AuthenticationRequired`; прежнее поведение задаёт `onRefreshFailure`.
- **`search.resolveUniqueName` возвращает `string | undefined`:** `undefined` приходил и раньше, если имени нет, но тип его не
  показывал. Добавьте проверку там, где компилятор её потребует.
- `cases.create` с `id` в теле вычисляет недостающие `rid` расписания, цен и действий из этого `id`: повторный вызов с тем же
  телом отправляет то же содержимое. Раньше `rid` каждый раз были новыми. Заданные `rid` не меняются, вычисленные с ними не
  совпадают. Без `id` значения случайные, как прежде.
- **`expandRecurringTimetableCases` больше не показывает занятие на прежнем месте** перенесённого, отменённого или удалённого
  заказа серии (`createSingleCases: true`). Вычисляются только появления после `singleCasesCreatedUntil`.
- **`list()` личного списка скрывает удалённые элементы** у всех типов, если не передан `includeDeleted: true`. Раньше у
  контактов, заметок, контекстов, ресурсов, услуг, событий и календарей приходили строки элементов, удалённых другим
  участником или сервером, а `get` по их `id` отвечал `NotFound`. Страница теперь бывает короче `take` и даже пустой:
  конец списка определяйте по `hasMore`. Если вы показывали такие строки, передайте `includeDeleted: true` и проверяйте
  `meta.deleteState`.
- **`update` элементов всегда проверяет версию** и берёт её из `meta.version` тела: `update({ ...item, name })` записывает
  прочитанный элемент без опций. Раньше без `versionToCheck` SDK вырезал версию из тела. Что проверить:
  - запись устаревшего элемента у календарей, ресурсов, услуг, программ и карт лояльности теперь даёт `VersionConflict`, а
    раньше стирала чужие изменения. Прочитайте элемент заново и повторите правку;
  - тело, собранное без `meta`, передавайте с `versionToCheck`, иначе — `InvalidInput` до запроса с кодом
    `ItemInputProblemCode.VersionRequired`;
  - повтор `update` после потерянного ответа тоже может дать `VersionConflict`: первая запись прошла, перечитайте элемент;
  - серию с `createSingleCases: true` перед `update` прочитайте заново: создавая отдельные заказы, сервер меняет её версию.
- **`marginTimeSec` удалён из настроек поведения услуги** (`ServiceBehaviorSettings`): значение сохранялось, но перерыв между
  заказами не задавало. Замените `services.patchBehaviorSettings(id, { marginTimeSec: 900 })` на
  `services.patch(id, { marginTime: 900 })`. У ресурсов `marginTimeSec` работает по-прежнему. Что проверить:
  - с `marginTime` перерыв начнёт действовать: свободных слотов станет меньше, а запись вплотную сервер отклонит;
  - настройки услуги, прочитанные прежней версией SDK и сохранённые у вас, прочитайте заново или уберите из них
    `marginTimeSec`: с этим полем запись отклоняется целиком (`InvalidInput` до запроса);
  - старый тег `:MarginTime` у услуги стал обычным: он виден в `tags` и удаляется через `services.removeTags`, а
    `updateTags` без него тоже его удалит.

Ниже — изменения описаний и примеров, поведение методов в них прежнее.

- **Проверьте даты у уже созданных серий.** `beginDate` и `endDate` события-серии — границы всех появлений, а не первого:
  сервер их не вычисляет, и вне их серии нет ни в расписании, ни в занятости ресурсов. Четыре примера серий задавали конец
  первого появления; если вы взяли код из них, запишите верный `endDate` через `cases.patch`. Правило — в описании полей и в
  руководстве «Повторяемые события Timetable», раздел «Даты серии».
- Завершение (`cases.completeCase`) не освобождает время заказа и следующих появлений серии, а завершённую серию сервер менять
  не даёт. Чтобы закончить серию, используйте `Schedules.endAfter`.
- «Повторная регистрация» и перерыв между заказами учитывают и завершённые заказы. На отказ
  `ApiErrorName.ConsumerCaseTooClose` предложите другое время; название мешающего заказа — `parameters.other_order_name`.
- **Серия с `createSingleCases: true` сама время не занимает** (новое правило сервера, на `torrow.net` с 29.12.2026): его
  занимают отдельные заказы на 15 ближайших появлений, дальше время свободно. Нужно занять всё сразу — создавайте серию с
  `false`. Отмена или перенос одного заказа освобождает прежнее время, и сервер не возвращает заказ на место.
- **Будущие заказы серии вместе с записями клиентов удаляют** `createSingleCases: false` (раньше они оставались) и снятие
  расписания (`schedule: null` в `cases.patch`, тело без `schedule` в `cases.update`).
- Любая смена расписания серии расставляет её заказы заново, отдельные переносы теряются; завершение, отмена и удаление
  серии на её заказы не действуют. Подробно — руководство «Повторяемые события Timetable», раздел «Отдельные заказы серии».
- `ReportDeliveryType.Email`: сервер отвечает успехом, но письма с отчётами отключены. Используйте `Link`.
- Несуществующая короткая ссылка в `search.resolveShortUrl`: новая версия сервера отвечает `InvalidShortUrl`, прежняя —
  `StoredObjectNotFound`. Категория в обоих случаях `NotFound`: проверяйте её, а не имя.
- «Повторная регистрация» сравнивает повторяющийся заказ по его появлениям (на `torrow.net` с 28.12.2026): отказ приходит
  только рядом с ними, а не на всё время, пока идёт серия.
- Запись по датам: перерыв услуги (`marginTime`) должен помещаться между концом одного дня и началом следующего.
- `TimetableUnexpandedReason.InvalidSeriesDates`: названы условие и исправление.

### Fixed

- `update` событий, контактов, заметок и контекстов без `versionToCheck` отвечал ошибкой 500 (`ServerFailure`), если в теле
  что-то изменилось. Теперь прочитанный и изменённый элемент записывается.

## 0.84.0 — 2026-12-28

Перенос заказа на время с другой стоимостью и запись на ресурс, который не привязан к услуге, получают свои имена
отказов. Отказ «у клиента есть близкая запись» при переносе теперь означает, что заказ не изменён. `patch` услуги и события
больше не сбрасывает настройку `checkinPermission`, которую вы не передали.

### Added

- `ApiErrorName.OrderPriceChangeForbidden` (`CAN_NOT_CHANGE_ORDER_PRICE`) — клиент переносит заказ на время с другой
  стоимостью или предоплатой, дороже или дешевле. Категория — `Conflict`, прежние и новые суммы — в
  `error.serverError.parameters`. Организатор переносить на такое время может.
- `BookingWizardErrorReason.OrderPriceChange` — причина этого отказа у `bookings.changeOrder`: по ней он отличается от
  «время занято».
- `ApiErrorName.ResourceNotLinkedToService` (`RESOURCE_IS_NOT_LINKED_TO_SERVICE`) — ресурс не привязан к услуге; id ресурсов
  — в `error.serverError.parameters`. Приходит из расписаний, `bookings.listSlots`, создания и изменения заказа.

### Changed

- **`services.patch` и `cases.patch`: пропуск интервала больше его не снимает, нужен `null`.** `checkinPermission` теперь не
  заменяется целиком: переданная настройка меняется, пропущенная сохраняется. Раньше `patch` одной «Повторной регистрации»
  закрывал запись без входа, а `patch` одного уровня доступа снимал «Повторную регистрацию». Чтобы снять её, передайте
  `checkinPermission: { consumerMinTimeSecBetweenCasesInService: null }`; `checkinPermission: null` снимает обе настройки.
  `create` и `update` по-прежнему ничего не подставляют: без `userAccessLevel` сервер сохранит `Authenticated`.
- `bookings.changeOrder` на `ConsumerCaseTooClose` отдаёт `UpdateOrder: NotApplied` (был `Unknown`) и готовый
  `error.publicMessage`: сервер отказывает до изменений, перечитывать заказ не нужно. `cases.planCase`, `takeInWork` и
  `returnToVerification` при этом отказе тоже не меняют состояние заказа. При создании заказа исход, как и раньше,
  читайте в `effects`.
- Отказ `ResourceNotLinkedToService` — `InvalidInput` (по статусу 400 был `HttpFailure`): повтор не поможет, выберите другой
  ресурс или исправьте настройку услуги. `bookings.create` и `services.createOrder` отдают `CreateOrder: NotApplied`,
  `bookings.changeOrder` — `UpdateOrder: NotApplied` и готовый `error.publicMessage`.
- `contexts.create` при лимите тарифа отвечает `MaxNumberOfPersonalItems`, как создание остальных элементов: на torrow.net
  отдельного имени отказа для Context больше нет.

### Fixed

- `bookings.changeOrder` у услуги с перерывом между заказами (`marginTime`) отклонял любое новое время как занятое
  (`SlotUnavailable`), даже слот из `listSlots`. Теперь перенос на свободное время проходит.
- `bookings.listSlots` у такой услуги не показывал последний слот, если `searchPeriod` кончался вместе с ним, например в
  закрытие.

## 0.83.0 — 2026-12-26

Отказы «не хватает мест» и «у клиента есть близкая запись на эту услугу» получают имя и категорию `Conflict` вместо
`ServerFailure`. Сервер переводит их и отказы о занятом времени, ресурсе и количестве со статуса 500 на 409; SDK узнаёт
все пять по имени и работает при обоих статусах.

### Added

- `ApiErrorName.MaxNumberOfConsumers` (`MAX_NUMBER_OF_CONSUMERS_REACHED`) и `ConsumerCaseTooClose`
  (`OTHER_CONSUMER_CASE_TOO_CLOSE`): эти имена теперь приходят в `error.http.apiErrorName`.

### Changed

- Категория обоих отказов — `Conflict` (была `ServerFailure`): не повторяйте запрос, предложите другое время.
- `Conflict` не доказывает, что ничего не записано, — исход читайте в `effects`. При создании заказа его нет только при
  `CreateOrder: NotApplied`. При переносе рядом с другой записью клиента сервер отказывает, уже сохранив новое время:
  `bookings.changeOrder` отдаёт `UpdateOrder: Unknown`, `services.updateOrder` и `updateOrderInfo` — без effects;
  перечитайте заказ. Так же — при возврате отменённого заказа в работу (`cases.planCase`, `takeInWork`,
  `returnToVerification`): состояние уже сменено, участие осталось отменённым. Эти отказы не входят в `isServiceOrderConflictError`: она по-прежнему означает «заказ не создан».
- Если вы узнавали занятое время, ресурс или количество по статусу 500, перейдите на `getServiceOrderConflictReason(error)`.

### Fixed

- README услуг называет настоящие значения `ServiceOrderConflictReason`: `ResourceUnavailable`, `QuantityUnavailable`,
  `ServiceUnavailableAtTime`.

## 0.82.0 — 2026-12-26

Ожидаемые отказы сервера — лимит элементов тарифа, id другого типа, несуществующая короткая ссылка — получают категорию,
по которой понятно, что делать. На torrow.net сменились и статусы: лимит — 409, id другого типа — обычно 400, неверно
записанная короткая ссылка — 404 (раньше все — 500).

### Added

- `ApiErrorName.MaxNumberOfPersonalItems` (`MAX_NUMBER_OF_PERSONAL_LINKS`), `WrongObjectType` (`WRONG_OBJECT_TYPE`),
  `InvalidShortUrl` (`SHORTLINK_IS_INVALID`), `ObjectNotFound` (`OBJECT_NOT_FOUND`) и `StoredObjectNotFound`
  (`OBJ_OBJECT_NOT_FOUND`): эти имена теперь приходят в `error.http.apiErrorName`.
- `InvalidState` в JSDoc и в `errors` каталога операций у `create` элементов, `user.profiles.create` и `saveToMindMap`.
- Руководство по ошибкам: раздел «Лимит элементов тарифа», в том числе о `grantAccess`: он при лимите не отказывает, а
  возвращает профили без доступа в `failedToParticipate`.

### Changed

- Категория этих отказов определяется именем, а не статусом:
  - лимит элементов тарифа — `InvalidState` (по статусу была бы `Conflict`): повтор не поможет, нужно удалить элементы;
  - id объекта другого типа — `InvalidInput` (была `HttpFailure` или `ServerFailure`): исправьте id;
  - элемента или записи нет, а сервер ответил 500, — `NotFound` (была `ServerFailure`). Поэтому
    `search.resolveShortUrl` отвечает `NotFound` и на неверно записанную, и на несуществующую ссылку.
- Если вы узнавали эти отказы по статусу 500, перейдите на `error.category` или `error.http.apiErrorName`.

## 0.81.0 — 2026-12-26

Пакеты выходят без исходного кода и с собственной лицензией. Публичный API не изменился.

### Added

- Файл `LICENSE` в каждом пакете: SDK бесплатный, с ним можно создавать и продавать приложения, виджеты и сервисы,
  которые работают с Torrow. Раздел 2 описывает, как получить собственный ключ разработчика.
- `THIRD-PARTY-NOTICES` в `@torrow/sdk-client`: лицензии кода третьих лиц, на котором основан разбор cron.

### Changed

- В пакетах больше нет source maps, а JavaScript минифицирован. Имена классов и функций сохранены, стеки ошибок
  читаются; номера строк в них теперь указывают на сжатый файл. Типы не изменились.
- JSDoc, каталоги `@torrow/sdk-docs` и README пакетов больше не ссылаются на внутренние документы и закрытые
  репозитории: вместо ссылки — само правило.
- Вес приложения потребителя прежний: метки `__PURE__`, по которым сборщик убирает неиспользуемый код, сохранены.
- Ссылки манифестов, README пакетов и JSDoc ведут в публичный репозиторий примеров и руководств
  [torrow-sdk-examples](https://github.com/torrowtechnologies/torrow-sdk-examples). Там же — issues для вопросов и ошибок.
- Описания `DEFAULT_APP_CREDENTIALS` и `appCredentials`, README `@torrow/sdk-auth` и руководство по авторизации: общий
  ключ SDK — для знакомства, разработки и проверки, а продукту нужен собственный, бесплатный. Раздел «Ключ разработчика»
  говорит, как его получить и куда подставить. Ключ можно встраивать в страницы и мобильные приложения.
