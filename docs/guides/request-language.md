# Язык запроса

Как задать язык запросов к API Torrow и что от него зависит. Состояние сервера — на 2026-12-05 (production
`torrow.net`). Каждый метод отдельно не проверялся.

## Как задать

| Задача | Куда в SDK |
| --- | --- |
| Язык всех запросов клиента | `new TorrowClient({ language: "ru" })` — заголовок `Accept-Language` |
| Один вызов или смена языка интерфейса | `client.withLanguage("en")` — новый клиент с тем же конфигом и учётными данными |
| Клиент сессии `@torrow/sdk-auth` | `language` в опциях `TorrowAuth.connect` / `loginWithOtp` / `loginWithLink` / `fromTokens`, `TokenSession.open`, `createLoginFlow` и мастеров |
| Язык, сохранённый у пользователя | `client.user.preferences.get()` → `language` (`ru`, `en`, `es`, `zh` или `null`) |

- **Формат.** Код ISO 639-1. SDK приводит значение: обрезает пробелы, переводит в нижний регистр, отбрасывает регион
  (`ru-RU` → `ru`, `en_US` → `en`). Не код из двух латинских букв — `InvalidInput` из конструктора или `withLanguage`.
  Сервер тоже берёт первый тег `Accept-Language` и отбрасывает регион.
- **Без настройки** заголовок не отправляется, сервер выбирает язык сам (см. ниже).
- **Слои заголовков:** умолчания SDK → `defaultHeaders` → `Accept-Language` из `language` → заголовки запроса (`raw`,
  `HttpClient`) → `Authorization`. Загрузка и скачивание файлов по подписанному URL идут без языка.
- **Браузер.** `Accept-Language` с кодом — CORS-safelisted заголовок, лишнего preflight нет.
- **Вход `TorrowAuth.loginWithOtp` / `loginWithLink`.** Одно поле `language` задаёт и язык письма или SMS с кодом
  (тело запроса; не задан — `"ru"`), и `Accept-Language` клиента сессии. У пошагового `createLoginFlow` язык опций —
  заголовок, а язык письма — `start({ language })`.

Язык пользователя в язык запросов SDK сам не подставляет: прочитай `user.preferences` и передай `language` в клиент.

## Что зависит от языка

| Что меняется | Методы SDK | Правило сервера |
| --- | --- | --- |
| Текст ошибки — `TorrowSdkError.serverError.message` (и `innerError`) | все | Язык из `Accept-Language`; без заголовка — английский. Текста на этом языке нет — обычно английский |
| Названия продуктов лояльности в балансах и транзакциях | `user.getLoyaltyCard`; `loyalty.cards.get`, `list` (с `includeBalance`), `update`, `patch`, `getBalance`, `listTransactions`, `getSubscriptionBalance`, `getSubscriptionTransactions`; `accountingTransactions.getBalance`, `listTransactions`, `create`, `update`, `updateState` | Вариант названия, в `languageList` которого есть язык запроса (точное совпадение с учётом регистра); иначе вариант `default` |
| Текст ошибки по профилю или элементу в успешном ответе | `share`, `revokeOffer`, `grantAccess`, `declineAccess` у фасадов элементов (`failedToParticipate[].torrowError.message`); создание представлений `POST …/views/{pinned\|user}` — фасада нет, только `raw` | Как у текста ошибки. Имена представлений не локализуются |
| Язык письма или SMS с кодом удаления | `user.initDelete`; удаление пользователя в `@torrow/sdk-auth` | Первый тег `Accept-Language`, если `ru` или `en` → язык пользователя, если `ru` или `en` → `ru` |
| Язык письма или SMS с кодом (язык в теле) | `user.accounts.initAdd`, `contacts.sendCommunicationCode`; вход и добавление учётной записи `@torrow/sdk-auth` | Поле `language`, если `ru` или `en` → первый тег `Accept-Language` → язык пользователя (кроме входа: пользователь ещё не известен) → `ru` |
| Язык пользователя при регистрации | `user.register`, `session.registerUser`, регистрация при входе | Поле `language` из `ru`, `en`, `es`, `zh` → первый тег `Accept-Language` из того же списка → `ru`. Сохраняется как язык пользователя, выбирает шаблон начального пространства. SDK всегда отправляет поле (`normalizeRegistrationLanguage`, не задан — `ru`), поэтому заголовок здесь не участвует |

Уведомления поддерживают только `ru` и `en`: язык `es` или `zh` считается непереданным, сервер берёт следующий
источник. Регион сервер отбрасывает сам (`ru-RU` → `ru`).

**SDK подставляет язык в тело.** Вход и добавление учётной записи в `@torrow/sdk-auth` отправляют `language: "ru"`, если
язык не задан. Поле тела главнее заголовка и языка пользователя, поэтому без явного `language` код придёт на русском.

## Не зависит от языка

- **Язык передаётся, но сервер его не использует:** `loyalty.systems.create`, `update`, `get`, `list`;
  `loyalty.systems.createLoyaltyCard` (у новой карты нет балансов подписок); `loyalty.cards.createSubscription`
  (описание сервера утверждает обратное, код язык не читает).
- **Язык — параметр запроса, а не заголовок:** `reference.thesaurus` (`lng`), `reference.blockReasons` (`lng`),
  `actionHistory.list` (`language`), `announcements.list` (`language`), `search.advisedItems` (`language`),
  `reports.generate` (язык в теле).
- **Фоновые уведомления** (события элементов, напоминания) — на языке пользователя (`user.preferences`), а не запроса.
  Уведомления действий заказа — на языке текста организатора.
