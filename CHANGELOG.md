# Изменения

Версия примеров совпадает с версией пакетов `@torrow/sdk-*`.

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
