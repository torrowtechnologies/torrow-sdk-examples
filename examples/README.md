# Examples

Исполняемые сценарии для `@torrow/sdk-client` / `@torrow/sdk-auth`.

- **Node** (`examples/node/`): `npx tsx examples/node/<domain>/<file>.ts`
- **Browser** (`examples/browser/`): Vite — см. [`examples/browser/README.md`](browser/README.md)

Индекс node-сценариев и метаданные (`auth`, env, mutates) — в `examples/index.json`.
Повторяемые события и явное разворачивание исходного Timetable: [руководство](../docs/guides/timetable-recurrence.md) и три самодостаточных сценария в каталоге ниже.

## Как устроены примеры

- Один файл — один сценарий; он читается сверху вниз, начиная с `main`.
- Пример сам создаёт нужные элементы и файлы, получает их ID через SDK, проверяет результат и удаляет созданное.
  Подставлять свои ID в код не нужно, настраивается только вход (`.env`).
- Примеры работают с настоящим сервисом `https://torrow.net`. Запускайте их под отдельной тестовой учётной записью:
  если сценарий прервётся, созданные элементы останутся в ней, их ID — в выводе.
- `node/_shared/` — вход, чтение настроек и вспомогательные функции примеров. В приложение его не переносите: вызовы SDK
  по теме примера находятся в самом файле.
- Столбец `Mutates` в таблице ниже показывает, меняет ли пример данные на сервере.

### Browser

| Domain | Scenario | File | Type |
|---|---|---|---|
| `browser` | Lit Web Component: публичная услуга → `getCheckInSchedule(FreeTimeSlots)` → `createOrder` → guest token | `browser/booking-widget/` | `browser` |
| `browser` | Guest order status / `paymentUrl` по `securityToken` | `browser/guest-order/` | `browser` |
| `browser` | SPA OTP: `loginWithOtp` + `LocalStorageTokenStorage`; выбор страны → регион учётной записи | `browser/spa-auth/` | `browser` |
| `browser` | Contact card: anonymous `?id=` → карточка (адрес / pinned notes / отзывы) | `browser/contact-card/` | `browser` |
| `browser` | Прокси на своём домене (CORS), ключ разработчика в странице, условия Torrow | `browser/README.md` | `browser` |

Запуск: [`examples/browser/README.md`](browser/README.md) (`npm --prefix examples/browser run dev`).

## RID вложенных сущностей

Типизированные фасады создают отсутствующий `rid` до HTTP-запроса, а валидный RID клиента сохраняют буквально.
В примерах ниже рядом показаны автоматический вариант и стабильная идентичность, заранее созданная публичным
`generateRid()` (соседними элементами либо в двух смысловых списках одной структуры). После записи сценарии проверяют
оба значения и то, что SDK не изменил исходный draft.

| Вложенная структура | Домены | Исполняемый пример |
|---|---|---|
| `Address` | Contact, Profile | [contacts-create-extended.ts](node/item-contacts/contacts-create-extended.ts), [user-profiles-add-body.ts](node/profiles/user-profiles-add-body.ts) |
| `Communication` | Contact, Profile | [contacts-create-extended.ts](node/item-contacts/contacts-create-extended.ts), [user-profiles-add-body.ts](node/profiles/user-profiles-add-body.ts) |
| `MemorableDate` | Contact, Profile | [contacts-create-extended.ts](node/item-contacts/contacts-create-extended.ts), [user-profiles-add-body.ts](node/profiles/user-profiles-add-body.ts) |
| `ScheduleRange` | Service, Resource, Case и расписания цен | [services-patch.ts](node/item-services/services-patch.ts), [services-patch-price.ts](node/item-services/services-patch-price.ts), [resource-items-create-extended.ts](node/item-resources/resource-items-create-extended.ts), [cases-patch.ts](node/item-cases/cases-patch.ts) |
| `CaseAction` | Service, Case | [services-patch.ts](node/item-services/services-patch.ts), [cases-patch.ts](node/item-cases/cases-patch.ts), [case-actions-service-reminder.ts](node/case-actions/case-actions-service-reminder.ts) |
| `PersonalReminder` | Contact, Note, Context, Calendar, Case, Service, Resource | [notes-update-reminders.ts](node/item-notes/notes-update-reminders.ts), [notes-reminders-channels.ts](node/item-notes/notes-reminders-channels.ts), [notes-reminders-recurring.ts](node/item-notes/notes-reminders-recurring.ts), [notes-reminders-edit.ts](node/item-notes/notes-reminders-edit.ts), [cases-reminder-reschedule.ts](node/item-cases/cases-reminder-reschedule.ts), [salon-reminders.ts](node/booking/via-wizard/salon-reminders.ts) |

`updateReminders` / `editReminders` реализованы общим item-фасадом, поэтому примеры Note демонстрируют тот же контракт
для всех семи перечисленных доменов. Модель хранения личных напоминаний: список принадлежит текущему пользователю на
элементе, запись заменяет его целиком (версии нет), на элементе не больше 5 напоминаний, каналы только Email и Push,
cron в UTC; повторная запись уменьшает `remainingCount` ближайшего повторяющегося напоминания. Собирайте напоминания
через `PersonalReminders` (rid и канал Push по умолчанию; повтор — общая модель `Recurrence`, свой cron —
`RecurrenceFrequency.Custom`), разбирайте прочитанные через `PersonalReminders.describe` в ту же форму, что принимает `create`, и собирайте обратно
через `create` — [notes-reminders-recurring.ts](node/item-notes/notes-reminders-recurring.ts) показывает и
преобразования повтора в обе стороны с `timeZone`. Риски доставки (нет канала, Email не настроен) сообщает
`personalReminderDeliveryWarnings` — [notes-reminders-channels.ts](node/item-notes/notes-reminders-channels.ts). При
создании события напоминания создателя передают в `cases.create(item, { profileId, checkIn: { reminders } })`; в мастере записи — в
`bookings.create(session, { reminders })`. Сервер при любой записи события удаляет у участника напоминания раньше
старого начала; `cases.update` / `cases.patch` / `bookings.changeOrder` возвращают напоминания текущего пользователя сами
и сообщают исход в `reminderRestore` (`cases.update` — только при сбое, в `effects` ошибки) — [cases-reminder-reschedule.ts](node/item-cases/cases-reminder-reschedule.ts),
[salon-reminders.ts](node/booking/via-wizard/salon-reminders.ts).

## Изменение публичности заметки и контакта

Примеры [notes-update-publicity.ts](node/item-notes/notes-update-publicity.ts) и [contacts-update-publicity.ts](node/item-contacts/contacts-update-publicity.ts) создают временный элемент с публичностью `Personal`, меняют её на `Link` через отдельный метод `updatePublicity` и подтверждают изменение через `get`. Прочитанная версия передаётся в `versionToCheck`; после успешных проверок элемент удаляется. При ошибке сценарий останавливается без автоматического повтора записи или удаления; ID созданного элемента остаётся в выводе для проверки состояния.

Запуск из корня репозитория с настройками сессии/auth в `.env` (см. [общую авторизацию](node/_shared/README.md)):

```powershell
node --env-file=.env --import tsx examples/node/item-notes/notes-update-publicity.ts
node --env-file=.env --import tsx examples/node/item-contacts/contacts-update-publicity.ts
```

## Теги календаря и заметки

Примеры [calendars-tags.ts](node/item-calendars/calendars-tags.ts) и [notes-tags.ts](node/item-notes/notes-tags.ts) создают собственный временный элемент, читают его теги, задают список через `updateTags`, полностью заменяют его и очищают через `[]`; `notes-tags.ts` также добавляет и убирает один тег через `addTags` / `removeTags`. Каждую запись защищает версия из свежего `get`; результат подтверждается отдельным чтением. После успешных проверок элемент удаляется.

`tags` не передаётся через обычные `create`/`update`. `updateTags(id, string[])` заменяет весь список; для очистки используют `[]`, а не `null`. `addTags` / `removeTags` сами читают элемент и меняют только перечисленные теги (`{ itemId, version, tags, changed }`). У услуги и ресурса теги настроек поведения (`60:DisableUpdateOrderTime`, …) эти методы сохраняют; меняют их `updateBehaviorSettings` / `patchBehaviorSettings` и `behaviorSettings` в теле `create` / `update` (вторая запись тегов). В read-карточке optional `tags` может отсутствовать: серверный `null` удаляет ключ, явный `[]` сохраняется. Отсутствие тегов не определяет права на элемент; примеры отдельно проверяют `itemContentType: Full`.

Запуск из корня репозитория с настройками сессии/auth в `.env`:

```powershell
node --env-file=.env --import tsx examples/node/item-calendars/calendars-tags.ts
node --env-file=.env --import tsx examples/node/item-notes/notes-tags.ts
```

При ошибке повтор записи и автоматическое удаление не выполняются: состояние проверяют отдельно по выведенному ID.

## Форматы заметок

Публичный `NoteType` содержит только `Html`, `Markdown` и `Text`, включая OpenAPI-типы. Остальные серверные строки формата становятся `Text`; отсутствие/null noteType сохраняются. Доменное data всегда строка: null/missing → "", остальные нестроковые значения отклоняются. Нормализация не подтверждает Full/права. Raw/OpenAPI data сохраняет широкий контракт. Создание и полный update требуют явного `data:string` через `NoteItemForCreateOrUpdate`; update/patch очищают через `data:""`, а пропуск в patch сохраняет исходное содержимое. SDK отправляет строку без преобразований; backend может нормализовать пустую/пробельную строку.

Html CRUD: `node/item-notes/notes-crud.ts`. Markdown CRUD с точной проверкой текста и удалением в `finally`: `node/item-notes/notes-crud-markdown.ts`. Запуск: `npx tsx examples/node/item-notes/notes-crud-markdown.ts` из корня репозитория; сессия — по инструкции `node/_shared/README.md`.

Обработка отсутствия прав на элемент: [руководство](../docs/guides/item-access-errors.md), [живое чтение](node/errors/item-access-denied.ts) и [автономные отказы чтения/записи](node/errors/item-access-denied-mock.ts).

## Частичное обновление элементов (patch)

Все доступные методы обновления полей имеют отдельный пример рядом с CRUD соответствующего элемента:

| Метод | Пример |
|---|---|
| `contexts.patch` | [contexts-patch.ts](node/item-contexts/contexts-patch.ts) |
| `contacts.patch` | [contacts-patch.ts](node/item-contacts/contacts-patch.ts) |
| `notes.patch` | [notes-patch.ts](node/item-notes/notes-patch.ts) |
| `calendars.patch` | [calendars-patch.ts](node/item-calendars/calendars-patch.ts) |
| `services.patch` | [services-patch.ts](node/item-services/services-patch.ts) |
| `resources.patch` | [resource-items-patch.ts](node/item-resources/resource-items-patch.ts) |
| `cases.patch` | [cases-patch.ts](node/item-cases/cases-patch.ts) |
| `loyalty.systems.patch` | [loyalty-systems-patch.ts](node/item-loyalty-systems/loyalty-systems-patch.ts) |
| `loyalty.cards.patch` | [loyalty-cards-patch.ts](node/item-loyalty-cards/loyalty-cards-patch.ts) |

Отдельный пример [services-patch-price.ts](node/item-services/services-patch-price.ts) показывает замену и очистку цен услуги.
Примеры создают временный элемент, выводят пройденные шаги и итог через `console.log`, а после успешного сценария удаляют элемент. Настройка сессии: [общий auth helper](node/_shared/README.md).

Например, запуск события и календаря из корня репозитория:

```powershell
node --env-file=.env --import tsx examples/node/item-cases/cases-patch.ts
node --env-file=.env --import tsx examples/node/item-calendars/calendars-patch.ts
```

## Файлы и аватар элемента

Основной путь загрузки файлов — `client.<domain>.prepareAndUploadFiles(id, entries, options?)`: метод загружает новые файлы и возвращает фрагмент (`{ image? }`, у контакта `{ photos, image? }`, у заметки `{ files, image? }`), который передаётся в `create` или `patch`. Аватар — первая картинка набора; `prepareAndUploadFiles(id, null, { current })` снимает его. Модель и правила: [capability-map «Аватар элемента»](../docs/agents/capability-map.md#аватар-элемента).

Если байты загружает клиент (MCP-агент своим HTTP-клиентом, браузер с прогрессом), вместо `prepareAndUploadFiles` используйте `client.<domain>.prepareFileUploadUrls(id, entries, options?)`: те же правила набора, но новый файл задаётся описанием без байтов (`{ fileName, contentType?, fileSize?, clientKey? }`), а метод возвращает presigned URL для каждого PUT и тот же фрагмент. Клиент загружает файлы (без `Authorization`) и только затем передаёт фрагмент в `create` / `patch` — иначе сервер отклонит запись (`FileNotChecked`). Примеры: `node/item-notes/notes-file-upload-urls.ts` (копия аватара, `Copy`-загрузка прикреплённой картинки), `node/item-contacts/contacts-file-upload-urls.ts` (свой аватар, перевыпуск URL), `node/item-services/services-file-upload-urls.ts` (отказ create до загрузки).

| Сценарий | Пример |
|---|---|
| Контакт: обрезка аватара, замена фото, снятие | [contacts-avatar.ts](node/item-contacts/contacts-avatar.ts) |
| Заметка: аватар из первой картинки вложений | [notes-avatar.ts](node/item-notes/notes-avatar.ts) |
| Домены без списка: создать → заменить → снять | `*-create-extended.ts` в `item-services`, `item-resources`, `item-cases`, `item-calendars`, `item-contexts`, `item-loyalty-systems` |

Примеры с `storage` в имени (`*-storage-*.ts`) — **низкоуровневые**: они показывают отдельные эндпоинты `client.<domain>.storage` (`get*PutUrl`, `upload*`, `get*Info`). Для установки аватара и набора файлов используйте `prepareAndUploadFiles`. Картинки вне модели аватара (`initialSubscription.image` программы, картинки подписок карт) загружаются через `loyalty.systems.storage.uploadImage`. В `node/_shared/file-utils.ts` остались только чтение ассетов, скачивание и сравнение байтов: загрузку выполняет SDK.

## Тестирование через подадреса

Живые проверки входа и работы от нескольких пользователей не требуют отдельных ящиков и ручного ввода кода. Нужен
один IMAP-ящик (`TORROW_IMAP_HOST`, `TORROW_IMAP_USER`, `TORROW_IMAP_PASSWORD`), который принимает письма на
подадреса `local+метка@domain` (Mail.ru, Gmail, Яндекс). Для сервера Torrow каждый подадрес — отдельная учётная
запись, а письма с кодами приходят в тот же ящик, откуда их читает IMAP-`getCode` примеров (`isImapMailboxAddress`
считает подадрес адресом ящика).

Прочитанное письмо с кодом IMAP-`getCode` сразу удаляет из ящика (`\Deleted` + `EXPUNGE`, мимо «Корзины»), поэтому
прогоны не копят мусор. Удаляются только письма, прошедшие все фильтры чтения: отправитель `TORROW_MAIL_SENDER`,
получатель, подстрока темы, время после начала ожидания и код в теле. Остальную почту ящика код не трогает. Письмо,
которое пришло после истечения ожидания, или код, который пример не читает, остаются в ящике.

| Роль | Адрес | Как появляется пользователь |
| --- | --- | --- |
| Владелец | `TORROW_AUTH_ACCOUNT_NAME` = `TORROW_IMAP_USER` (или его подадрес) | существующий пользователь |
| Второй пользователь (peer) | постоянный подадрес, например `local+sdkpeer@domain` | регистрируется автоматически при первом входе |
| Временный пользователь регистрации/удаления | `local+sdkreg<время>@domain`, создаёт пример | пример регистрирует и сам удаляет |

Пример `.env` для двух пользователей:

```dotenv
TORROW_AUTH_ACCOUNT_NAME=local@domain
TORROW_AUTH_ACCOUNT_TYPE=Email
TORROW_IMAP_HOST=imap.domain
TORROW_IMAP_USER=local@domain
TORROW_IMAP_PASSWORD=<пароль приложения IMAP>
TORROW_PEER_AUTH_ACCOUNT_NAME=local+sdkpeer@domain
TORROW_PEER_AUTH_ACCOUNT_TYPE=Email
TORROW_PEER_TOKEN_FILE=examples/.torrow-peer-subaddr-session.json
```

Как это работает:

- **Вход.** `openExampleAuthSession` / `openPeerExampleAuthSession` восстанавливают сессию из файла токенов, а
  без живого access входят по OTP: код из письма читает IMAP. Файлы `examples/.torrow-*session*.json` в
  `.gitignore`. Файлы токенов разных пользователей не смешивать: при смене адреса peer задай новый
  `TORROW_PEER_TOKEN_FILE`.
- **Второй пользователь.** Если peer — подадрес ящика, а сервер ответил `RegistrationRequired`,
  `openPeerExampleAuthSession` регистрирует его (`session.registerUser`, профиль «Пример Peer SDK»). Чужой адрес не
  регистрируется. Пользователь остаётся на сервере и используется повторно: примеры `participation/*`,
  `errors/item-access-denied.ts`.
- **Регистрация и удаление.** Примеры `auth/*/register-*`, `decline-registration`, `delete-registered-user` создают
  новый подадрес `+sdkreg<время>` (`examples/node/_shared/test-user.ts`) и удаляют пользователя в конце. Прерванный
  прогон очищается повторным запуском с `TORROW_REGISTER_ACCOUNT_NAME` = оставшийся адрес.
- **Лимит кода — на учётную запись.** Сервер не отправляет новый код той же учётной записи чаще раза в несколько
  секунд, а после нескольких кодов подряд — `CODE_REQUEST_LIMIT_EXCEEDED` с паузой до ~15 минут
  (`retryAfterSeconds`). Для серии примеров входа давай каждому свой подадрес — лимиты у них независимые:
  `TORROW_AUTH_ACCOUNT_NAME=local+sdkpeer@domain node --env-file=.env --import tsx examples/node/auth/object/login.ts`
  (зарегистрированный peer подходит для `login`; для `raw/send-code.ts` годится любой новый подадрес).
  `withCodeRequestBackoff` в примерах регистрации ждёт `retryAfterSeconds`.
- **Не покрывается подадресами:** вход по телефону (SMS, Mobile ID) и по ссылке Telegram — нужен телефон и человек.
- `TORROW_AUTH_SUPPORTED_METHODS_JSON` — только способы подтверждения телефона (`VerificationMethod`: `Sms`,
  `TelegramGateway`, `FlashCall`, `MtsMobileId`); для Email не нужен.

## Сценарии

В `examples/index.json` для каждого сценария сохранён полный список env. В таблице ниже столбец `Optional env (specific)` содержит только переменные, которые не входят в общие auth/session-настройки.

### Общие optional env

Сессия и хранилище токенов: `TORROW_AUTH_DEVICE_TYPE`, `TORROW_CLIENT_ID`, `TORROW_CLIENT_SECRET`, `TORROW_DEVICE_ID`, `TORROW_TOKEN_FILE`.

OTP и получение кода: `TORROW_AUTH_ACCOUNT_NAME`, `TORROW_AUTH_ACCOUNT_TYPE`, `TORROW_AUTH_CAPTCHA`, `TORROW_AUTH_CAPTCHA_TYPE`, `TORROW_AUTH_COUNTRY`, `TORROW_AUTH_INVITE_SESSION_ID`, `TORROW_AUTH_LANGUAGE`, `TORROW_AUTH_PREFERRED_METHOD`, `TORROW_AUTH_REGION_STORAGE_ID`, `TORROW_AUTH_SCOPES_JSON`, `TORROW_AUTH_SUPPORTED_METHODS_JSON`, `TORROW_IMAP_HOST`, `TORROW_IMAP_PASSWORD`, `TORROW_IMAP_PORT`, `TORROW_IMAP_SECURE`, `TORROW_IMAP_TLS_REJECT_UNAUTHORIZED`, `TORROW_IMAP_USER`, `TORROW_MAIL_POLL_INTERVAL_MS`, `TORROW_MAIL_SENDER`, `TORROW_MAIL_SUBJECT_INCLUDES`, `TORROW_MAIL_WAIT_TIMEOUT_MS`.

Вход по ссылке: `TORROW_AUTH_CREATE_SESSION_ACCOUNT_TYPE`, `TORROW_AUTH_TELEGRAM_POLL_INTERVAL_SECONDS`, `TORROW_AUTH_TELEGRAM_POLL_TIMEOUT_SECONDS`.

Дополнительная peer-сессия: `TORROW_PEER_AUTH_ACCOUNT_NAME`, `TORROW_PEER_AUTH_ACCOUNT_TYPE`, `TORROW_PEER_TOKEN_FILE`.

Переменные из этих групп применяются только тогда, когда пример использует соответствующий auth flow. Обязательные для конкретного сценария значения всё равно перечислены в `Required env`.

### Таблица примеров (node)

| Domain | Scenario | File | Auth | Required env | Optional env (specific) | Mutates |
|---|---|---|---|---|---|---|
| `accounting-transactions` | Баланс автоматически созданной карты пользователя Torrow — | `node/accounting-transactions/accounting-transactions-balance.ts` | `required` | — | — | `no` |
| `accounting-transactions` | Список транзакций автоматически созданной карты пользователя Torrow — | `node/accounting-transactions/accounting-transactions-list.ts` | `required` | — | — | `no` |
| `accounting-transactions` | Список транзакций подписки карты лояльности — | `node/accounting-transactions/accounting-transactions-subscription-list.ts` | `required` | — | — | `yes` |
| `action-history` | история действий по элементу — create → update → `client.actionHistory.list({ itemIds })`. | `node/action-history/action-history-list.ts` | `required` | — | — | `yes` |
| `announcements` | Список объявлений — **`client.announcements.list`**. | `node/announcements/announcements-list.ts` | `required` | — | — | `no` |
| `api-keys` | Ключ API: создать — **`client.apiKeys.create`**, вызвать API этим ключом — **`new TorrowClient({ apiKey })`**, | `node/api-keys/api-keys-create-delete.ts` | `required` | — | — | `yes` |
| `api-keys` | Список API-ключей — **`client.apiKeys.list`**. | `node/api-keys/api-keys-list.ts` | `required` | — | — | `no` |
| `auth` | Демо реактивного 401→refresh→retry (**`refreshOnUnauthorized`**, по умолчанию **true**). | `node/auth/auth-401-refresh-retry.ts` | `required` | — | — | `no` |
| `auth` | **Канон:** справочник стран для экрана входа и регион учётной записи — без сети и без входа. | `node/auth/auth-account-countries.ts` | `none` | — | — | `no` |
| `auth` | **Канон API:** вход → публичная услуга → чтение без входа (гостевой **`new TorrowClient()`**). | `node/auth/auth-anonymous-public-service.ts` | `required` | — | — | `yes` |
| `auth` | **Канон:** restore сессии — **`TorrowAuth.connect`** + **`FileTokenStorage`**. | `node/auth/auth-connect.ts` | `required` | — | — | `no` |
| `auth` | Сид токенов «от хоста»: **`TorrowAuth.fromTokens`** → **`MemoryTokenStorage`**. | `node/auth/auth-from-tokens.ts` | `required` | — | — | `no` |
| `auth` | **Канон:** выход — **`session.logout()`** (revoke refresh + clear **`FileTokenStorage`**). | `node/auth/auth-logout.ts` | `required` | — | — | `yes` |
| `auth` | Явный **`session.refresh()`** после **`TorrowAuth.connect`**. | `node/auth/auth-refresh.ts` | `required` | — | — | `no` |
| `auth` | Добавление учётной записи (способа входа) **одним вызовом с колбэками**: `session.addAccount({ account, | `node/auth/functional/add-account.ts` | `none` | — | — | `yes` |
| `auth` | Отказ от регистрации с выходом **одним вызовом с колбэками**: `loginWithOtp` + `onRegistrationRequired`. | `node/auth/functional/decline-registration.ts` | `required` | — | — | `yes` |
| `auth` | **Очистка после `object/register-user.ts`:** удаление тестового пользователя одним вызовом — **`session.deleteUser`**. | `node/auth/functional/delete-registered-user.ts` | `required` | — | — | `yes` |
| `auth` | Captcha в OTP **`sendCode`** через **`TorrowAuth.loginWithOtp`** (не **`loginWithLink`**). | `node/auth/functional/login-captcha.ts` | `required` | `TORROW_AUTH_ACCOUNT_NAME`, `TORROW_AUTH_ACCOUNT_TYPE` | — | `no` |
| `auth` | Email OTP: **`TorrowAuth.loginWithOtp`** + IMAP **`getCode`**. | `node/auth/functional/login-email-imap.ts` | `required` | `TORROW_AUTH_ACCOUNT_NAME`, `TORROW_AUTH_ACCOUNT_TYPE`, `TORROW_IMAP_HOST`, `TORROW_IMAP_PASSWORD`, `TORROW_IMAP_USER` | — | `no` |
| `auth` | **Канон:** Mobile ID — **`TorrowAuth.loginWithOtp`** + **`supportedMethods: [MtsMobileId]`**. | `node/auth/functional/login-mobile-id.ts` | `required` | `TORROW_AUTH_ACCOUNT_NAME`, `TORROW_AUTH_ACCOUNT_TYPE` | — | `no` |
| `auth` | **Канон:** Telegram deep-link — **`TorrowAuth.loginWithLink`** (`onLink` → authUrl → Start у бота). | `node/auth/functional/login-with-link.ts` | `required` | — | — | `no` |
| `auth` | Вход существующего пользователя **одним вызовом с колбэками**: `TorrowAuth.loginWithOtp`. | `node/auth/functional/login.ts` | `required` | `TORROW_AUTH_ACCOUNT_NAME`, `TORROW_AUTH_ACCOUNT_TYPE` | — | `no` |
| `auth` | Новый пользователь: регистрация и удаление **одним вызовом с колбэками**. | `node/auth/functional/register-and-delete.ts` | `required` | — | — | `yes` |
| `auth` | Привязка адреса, по которому уже **вошли без регистрации** (учётная запись без пользователя). Сервер разрешает её: | `node/auth/object/add-account-signed-in-address.ts` | `required` | — | — | `yes` |
| `auth` | Добавление учётной записи (способа входа) **по шагам**: `session.createAddAccountFlow()` — `start({ account })` | `node/auth/object/add-account.ts` | `none` | — | — | `yes` |
| `auth` | Отказ от регистрации с выходом **объектами SDK по шагам**. | `node/auth/object/decline-registration.ts` | `required` | — | — | `yes` |
| `auth` | Пошаговый Mobile ID: приложение управляет ожиданием и SMS fallback без storage. | `node/auth/object/login-mobile-id.ts` | `required` | `TORROW_AUTH_ACCOUNT_NAME`, `TORROW_AUTH_ACCOUNT_TYPE` | — | `yes` |
| `auth` | Вход существующего пользователя **объектами SDK по шагам**: `createLoginFlow` → `fromTokens` → сессия. | `node/auth/object/login.ts` | `required` | `TORROW_AUTH_ACCOUNT_NAME`, `TORROW_AUTH_ACCOUNT_TYPE` | — | `yes` |
| `auth` | Новый пользователь: регистрация и удаление **объектами SDK по шагам**. | `node/auth/object/register-and-delete.ts` | `required` | — | — | `yes` |
| `auth` | **Канон:** регистрация нового пользователя по шагам — статус **`RegistrationRequired`** + **`session.registerUser`**. | `node/auth/object/register-user.ts` | `required` | — | — | `no` |
| `auth` | Добавление учётной записи (способа входа) **прямыми вызовами API**: `client.user.accounts.initAdd` отправляет код | `node/auth/raw/add-account.ts` | `none` | — | — | `yes` |
| `auth` | Отказ от регистрации с выходом **прямыми вызовами методов API**. | `node/auth/raw/decline-registration.ts` | `none` | — | — | `yes` |
| `auth` | Вход существующего пользователя **прямыми вызовами методов API** — слой без форм входа SDK. | `node/auth/raw/login.ts` | `required` | `TORROW_AUTH_ACCOUNT_NAME`, `TORROW_AUTH_ACCOUNT_TYPE`, `TORROW_CLIENT_ID`, `TORROW_CLIENT_SECRET` | — | `yes` |
| `auth` | Новый пользователь: регистрация и удаление **прямыми вызовами методов API**. | `node/auth/raw/register-and-delete.ts` | `none` | — | — | `yes` |
| `auth` | Low-level демо только **`sendCode`** (`POST /api/v1/auth/sendcode`) — без обмена на токены. | `node/auth/raw/send-code.ts` | `required` | `TORROW_AUTH_ACCOUNT_NAME`, `TORROW_AUTH_ACCOUNT_TYPE`, `TORROW_CLIENT_ID`, `TORROW_CLIENT_SECRET` | — | `yes` |
| `auth` | Добавление учётной записи (способа входа) **мастером по ключу интеграции** — как у хоста MCP: у хоста только ключ | `node/auth/wizard/add-account.ts` | `required` | — | — | `yes` |
| `auth` | Отказ от регистрации с выходом **мастером входа**. | `node/auth/wizard/decline-registration.ts` | `required` | — | — | `yes` |
| `auth` | Мастер удаления: **исчерпание попыток ввода кода**. Сервер даёт на код удаления 3 попытки; после третьего неверного | `node/auth/wizard/delete-code-attempts.ts` | `required` | — | — | `yes` |
| `auth` | Вход существующего пользователя **мастером входа**: `TorrowAuth.createLoginWizard` → `start` / `next`. | `node/auth/wizard/login.ts` | `required` | `TORROW_AUTH_ACCOUNT_NAME`, `TORROW_AUTH_ACCOUNT_TYPE` | — | `yes` |
| `auth` | Новый пользователь: регистрация и удаление **мастерами** — вход с регистрацией, затем удаление на клиенте сессии | `node/auth/wizard/register-and-delete.ts` | `required` | — | — | `yes` |
| `block-items` | Справочник причин блокировки — **`client.reference.blockReasons.list`** / **`getById`**. | `node/block-items/block-reason-list.ts` | `required` | — | — | `no` |
| `block-items` | Блокировка / разблокировка элементов (общий item-слой): услуга и заметка — | `node/block-items/block-unblock.ts` | `required` | — | — | `yes` |
| `booking` | Заявка Appeal через order API (пустой plan). | `node/booking/via-order-api/appeal.ts` | `required` | — | — | `no` |
| `booking` | Авто-аренда коворкинга (intervalMinutes: 120). | `node/booking/via-order-api/auto-rent-coworking.ts` | `required` | — | — | `no` |
| `booking` | Выезд электрика через order API. | `node/booking/via-order-api/electrician.ts` | `required` | — | — | `no` |
| `booking` | Экскурсия на дату через order API. | `node/booking/via-order-api/excursion-date.ts` | `required` | — | — | `no` |
| `booking` | Экскурсия на дату и время через order API. | `node/booking/via-order-api/excursion-datetime.ts` | `required` | — | — | `no` |
| `booking` | Заказ товаров через order API + проверка sale quantity. | `node/booking/via-order-api/goods.ts` | `required` | — | — | `yes` |
| `booking` | Персональный мастер (orderQuote: 1) через order API. | `node/booking/via-order-api/personal-master.ts` | `required` | — | — | `yes` |
| `booking` | Посуточная аренда коттеджа (intervalDays: 3). | `node/booking/via-order-api/rent-cottage.ts` | `required` | — | — | `yes` |
| `booking` | Переговорная + проектор (intervalMinutes: 90). | `node/booking/via-order-api/rent-office-equipment.ts` | `required` | — | — | `no` |
| `booking` | Почасовая аренда переговорной (intervalMinutes: 90). | `node/booking/via-order-api/rent-office.ts` | `required` | — | — | `yes` |
| `booking` | Заказ с оплатой наличными (cash): владелец подтверждает получение оплаты, затем снимает подтверждение. | `node/booking/via-order-api/salon-payment-confirm.ts` | `required` | — | — | `no` |
| `booking` | Платная запись через order API (cash). | `node/booking/via-order-api/salon-payment.ts` | `required` | — | — | `no` |
| `booking` | Салон через order API: тот же salonSpec/salonBookingPlan, что и via-wizard/salon. | `node/booking/via-order-api/salon.ts` | `required` | — | — | `yes` |
| `booking` | Владелец услуги с системой лояльности (CRM) записывает клиента через мастер записи: | `node/booking/via-wizard/admin-with-crm.ts` | `required` | — | — | `yes` |
| `booking` | Владелец услуги без системы лояльности (CRM) записывает клиента через мастер записи: | `node/booking/via-wizard/admin-without-crm.ts` | `required` | — | — | `yes` |
| `booking` | Платная заявка Appeal: оплата подключена к существующей услуге через `services.setPaymentResources`, запись — через | `node/booking/via-wizard/appeal-payment-group.ts` | `required` | — | — | `yes` |
| `booking` | Заявка Appeal через booking wizard (пустой plan). | `node/booking/via-wizard/appeal.ts` | `required` | — | — | `no` |
| `booking` | Автовыбор и «любой ресурс» в мастере записи: видимый шаг автовыбора и группа поздней привязки. | `node/booking/via-wizard/auto-choice-resource.ts` | `required` | — | — | `yes` |
| `booking` | Авто-аренда коворкинга через booking wizard (intervalMinutes: 120). | `node/booking/via-wizard/auto-rent-coworking.ts` | `required` | — | — | `no` |
| `booking` | Ссылка на запись: ресурсы групп и поля клиента, которые хост знает не от пользователя, а из ссылки. | `node/booking/via-wizard/booking-link.ts` | `required` | — | — | `yes` |
| `booking` | Отказ в отмене записи по сроку: гость записался на завтра, а срок отмены уже прошёл. | `node/booking/via-wizard/cancel-deadline.ts` | `required` | — | — | `yes` |
| `booking` | Смена ресурсов созданного заказа: bookings.changeOrder с resourceGroups, как «Изменить» на «Деталях заказа». | `node/booking/via-wizard/change-resources.ts` | `required` | — | — | `yes` |
| `booking` | Может ли заказчик сменить ресурсы своего заказа (bookings.changeOrder с resourceGroups): сейчас — нет. | `node/booking/via-wizard/customer-change-resources.ts` | `required` | — | — | `yes` |
| `booking` | Выезд электрика через booking wizard. | `node/booking/via-wizard/electrician.ts` | `required` | — | — | `no` |
| `booking` | Экскурсия на дату через booking wizard. | `node/booking/via-wizard/excursion-date.ts` | `required` | — | — | `no` |
| `booking` | Экскурсия на дату и время через booking wizard. | `node/booking/via-wizard/excursion-datetime.ts` | `required` | — | — | `no` |
| `booking` | Заказ товаров через booking wizard + проверка sale quantity. | `node/booking/via-wizard/goods.ts` | `required` | — | — | `yes` |
| `booking` | Гостевой estimatePrice: админ готовит публичную услугу, гость без Bearer считает цену. | `node/booking/via-wizard/guest-estimate.ts` | `required` | — | — | `yes` |
| `booking` | Гость без входа записывается на платную услугу и оплачивает заказ — как в приложении Torrow. | `node/booking/via-wizard/guest-payment.ts` | `required` | — | — | `yes` |
| `booking` | Init-gate: обязательная скрытая группа без AutoChoice и без ресурса → Blocked / InvalidHiddenStep на start. | `node/booking/via-wizard/init-gate-blocked.ts` | `required` | — | — | `no` |
| `booking` | «Будет начислено» рядом с ценой в мастере записи (bookingLoyaltyTransactions и bookings.estimatePrice). | `node/booking/via-wizard/loyalty-transactions.ts` | `required` | — | — | `yes` |
| `booking` | «Мои записи» гостя без входа: каждый заказ по сохранённой ссылке — одним вызовом bookings.getOrder. | `node/booking/via-wizard/my-bookings.ts` | `required` | — | — | `yes` |
| `booking` | Пропуск необязательной группы ресурсов в мастере записи и в созданном заказе (bookings.next, changeOrder). | `node/booking/via-wizard/optional-group-skip.ts` | `required` | — | — | `no` |
| `booking` | Персональный мастер (orderQuote: 1) через booking wizard. | `node/booking/via-wizard/personal-master.ts` | `required` | — | — | `yes` |
| `booking` | «Цена от» кандидатов шага ресурса до выбора времени (resourceMinimumPrice) и цена записи после выбора времени | `node/booking/via-wizard/price-from.ts` | `required` | — | — | `yes` |
| `booking` | Регистрация «на лету» при записи мастерами: гость → `AuthRequired` → мастер входа с шагом `Registration` → запись. | `node/booking/via-wizard/register-on-booking-wizard.ts` | `required` | — | — | `yes` |
| `booking` | Регистрация «на лету» при записи на услугу: гость → `AuthRequired` → вход с **`onRegistrationRequired`** → запись. | `node/booking/via-wizard/register-on-booking.ts` | `required` | — | — | `yes` |
| `booking` | Посуточная аренда коттеджа через booking wizard (intervalDays: 3). | `node/booking/via-wizard/rent-cottage.ts` | `required` | — | — | `yes` |
| `booking` | Переговорная + проектор через booking wizard (intervalMinutes: 90). | `node/booking/via-wizard/rent-office-equipment.ts` | `required` | — | — | `no` |
| `booking` | Почасовая аренда переговорной через booking wizard (intervalMinutes: 90). | `node/booking/via-wizard/rent-office.ts` | `required` | — | — | `yes` |
| `booking` | Запрет переноса настройкой услуги `disableUpdateOrderTimeBeforeMinutes` (тег `<minutes>:DisableUpdateOrderTime`): | `node/booking/via-wizard/reschedule-deadline-tag.ts` | `required` | — | — | `yes` |
| `booking` | Перенос заказа заказчиком, гостем и администратором с контролем занятости (bookings.changeOrder). | `node/booking/via-wizard/reschedule.ts` | `required` | — | — | `yes` |
| `booking` | Платная запись через booking wizard со способом оплаты Tinkoff: отказ провайдера и отказ SDK без контакта клиента. | `node/booking/via-wizard/salon-payment-tinkoff.ts` | `required` | — | — | `yes` |
| `booking` | Платная запись через booking wizard (cash). | `node/booking/via-wizard/salon-payment.ts` | `required` | — | — | `no` |
| `booking` | Салон через booking wizard: клиент записывается с напоминанием «за 30 минут» → перенос changeOrder → reminderRestore. | `node/booking/via-wizard/salon-reminders.ts` | `required` | — | — | `yes` |
| `booking` | Перенос созданного заказа на свободный слот из listSlots через client.bookings.changeOrder. | `node/booking/via-wizard/salon-reschedule.ts` | `required` | — | — | `no` |
| `booking` | Салон через booking wizard: тот же salonSpec/salonBookingPlan, что и via-order-api/salon. | `node/booking/via-wizard/salon.ts` | `required` | — | — | `yes` |
| `booking` | Старт мастера записи с заданными данными: мастер и поля клиента, которые хост знает до записи. | `node/booking/via-wizard/start-with-presets.ts` | `required` | — | — | `yes` |
| `case-actions` | Временная услуга: многошаговая правка списка действий декларативными правками `applyCaseActionEdits`. | `node/case-actions/case-actions-apply-edits.ts` | `required` | — | — | `yes` |
| `case-actions` | Временная услуга с базовым набором действий `CaseActionPresets.base`, поясом услуги и текстами по умолчанию. | `node/case-actions/case-actions-base-preset.ts` | `required` | — | — | `yes` |
| `case-actions` | Наборы действий с общими настройками приложения: `CaseActionPresets.configure` один раз задаёт тексты, языки | `node/case-actions/case-actions-configured-presets.ts` | `required` | — | — | `yes` |
| `case-actions` | Временная услуга с базовым набором действий и заказ на неё без своего списка: правка действий заказа одним вызовом. | `node/case-actions/case-actions-edit-case.ts` | `required` | — | — | `no` |
| `case-actions` | Временная услуга: правка отдельных действий уже созданной услуги одним вызовом — текст, срок напоминания, окно | `node/case-actions/case-actions-edit-service.ts` | `required` | — | — | `yes` |
| `case-actions` | Наследование действий заказом: свой список заказа заменяет действия услуги, сброс в null возвращает их. | `node/case-actions/case-actions-effective.ts` | `required` | — | — | `no` |
| `case-actions` | Временная услуга: тексты напоминания из фраз, переменных и флагов шаблона, подключение Max и разбор текстов. | `node/case-actions/case-actions-message-texts.ts` | `required` | — | — | `yes` |
| `case-actions` | Временная услуга с оплатой и набором действий `CaseActionPresets.withPayment` и текстами по умолчанию. | `node/case-actions/case-actions-payment-preset.ts` | `required` | — | — | `yes` |
| `case-actions` | Временная услуга: найти и поправить действие набора по умолчанию по ключу и постоянному `rid`. | `node/case-actions/case-actions-preset-rids.ts` | `required` | — | — | `yes` |
| `case-actions` | Временная услуга: изменить напоминание функциями списка действий и patch с проверкой версии. | `node/case-actions/case-actions-service-reminder.ts` | `required` | — | — | `yes` |
| `case-actions` | Временная услуга с базовым набором действий, тексты которого подставляет функция-источник из своего словаря. | `node/case-actions/case-actions-text-resolver.ts` | `required` | — | — | `yes` |
| `errors` | Автономное демо отказов чтения и записи: подставной fetch, без сети и токенов. | `node/errors/item-access-denied-mock.ts` | `none` | — | — | `no` |
| `errors` | Владелец создаёт закрытую заметку; второй аккаунт проверяет отказ чтения. | `node/errors/item-access-denied.ts` | `required` | — | — | `yes` |
| `errors` | Ответ сервера об ошибке (`TorrowSdkError.serverError`): повторная запись к мастеру на уже занятое время. | `node/errors/server-error-booking-conflict.ts` | `required` | — | — | `yes` |
| `export-import` | Экспорт подграфа — **`client.exportImport.exportSubgraph`**. | `node/export-import/export-subgraph.ts` | `required` | — | — | `yes` |
| `feedback` | Ответ на отзыв пользователя — ветка reply. | `node/feedback/feedback-message-thread.ts` | `required` | — | — | `yes` |
| `feedback` | Настройки отзывов на элементе — `updateFeedbackOptions` (`FeedbackOptions.feedbackType`). | `node/feedback/feedback-options.ts` | `required` | — | — | `yes` |
| `feedback` | Текстовый отзыв без оценки (FeedbackType.Message) — тот же `userfeedback`, что и Score. | `node/feedback/feedback-user-message.ts` | `required` | — | — | `yes` |
| `feedback` | Отзыв с оценкой (FeedbackType.Score) — как в приложении Torrow: `PUT .../item/{id}/userfeedback`. | `node/feedback/feedback-user-score.ts` | `required` | — | — | `yes` |
| `groups` | Размещение и группа вместе: **Pinned** (`client.links.attach`) + **group** (`client.groups.include`) → `groups.exclude`. | `node/groups/groups-attach-then-include.ts` | `required` | — | — | `yes` |
| `groups` | `client.groups.exclude` после include. Без search — см. `notes-include-exclude.ts`. | `node/groups/groups-exclude.ts` | `required` | — | — | `yes` |
| `groups` | `client.groups.include` после `notes.setGroup`. | `node/groups/groups-include.ts` | `required` | — | — | `yes` |
| `groups` | Группы (общий item-слой): контейнер + два member → `setGroup` → `groups.include` → | `node/groups/notes-include-exclude.ts` | `required` | — | — | `yes` |
| `integration` | Календарная интеграция: своя услуга → ExternalAuth → конфигурация → CAS → очистка. | `node/integration/external-calendar-integration-crud.ts` | `required` | — | — | `yes` |
| `integration` | Видеоинтеграция: своя услуга → ExternalAuth → конфигурация → CAS → очистка. | `node/integration/video-telephony-integration-crud.ts` | `required` | — | — | `yes` |
| `integration` | Общая Wappi-интеграция двух услуг: preview → OLD-фильтр → CAS → no-op → очистка. | `node/integration/wappi-api-token-update.ts` | `required` | — | — | `yes` |
| `integration` | WebHook-интеграция: услуга → конфигурация → привязка → CAS → readback → очистка. | `node/integration/webhook-integration-crud.ts` | `required` | — | — | `yes` |
| `item-calendars` | Создание календаря с полями формы приложения Torrow: **`name`**, **`description`**, | `node/item-calendars/calendars-create-extended.ts` | `required` | — | — | `yes` |
| `item-calendars` | создать календарь — `client.calendars.create` → `get` + сверка полей. | `node/item-calendars/calendars-create.ts` | `required` | — | — | `yes` |
| `item-calendars` | CRUD календаря — `client.calendars.create` → `get` → `update` → `get` → `delete`. | `node/item-calendars/calendars-crud.ts` | `required` | — | — | `yes` |
| `item-calendars` | расписание календаря — `client.calendars.getTimetable` (`PUT .../calendars/{id}/timetable`). | `node/item-calendars/calendars-get-timetable.ts` | `required` | — | — | `yes` |
| `item-calendars` | добавить событие в календарь — `client.calendars.includeCase` | `node/item-calendars/calendars-include-case.ts` | `required` | — | — | `yes` |
| `item-calendars` | личный список календарей — `client.calendars.list` (`GET /api/v1/calendars/personallist`). | `node/item-calendars/calendars-list-personal.ts` | `required` | — | — | `no` |
| `item-calendars` | Временный календарь: частичное изменение описания и вида, затем no-op. | `node/item-calendars/calendars-patch.ts` | `required` | — | — | `yes` |
| `item-calendars` | Повторяемое событие с пятипольным cron: create → исходный Timetable → исключённое появление. | `node/item-calendars/calendars-recurring-cron.ts` | `required` | — | — | `yes` |
| `item-calendars` | Повторяемое событие календаря: create → исходный Timetable → виртуальные появления. | `node/item-calendars/calendars-recurring-interval.ts` | `required` | — | — | `yes` |
| `item-calendars` | Теги временного календаря: чтение → установка → полная замена → очистка → удаление. | `node/item-calendars/calendars-tags.ts` | `required` | — | — | `yes` |
| `item-calendars` | статистика расписания календарей — `client.calendars.getTimetableStatistics` | `node/item-calendars/calendars-timetable-statistics.ts` | `required` | — | — | `yes` |
| `item-calendars` | Создание календаря → обновление `solutionData` → `get` + сверка полей → удаление. | `node/item-calendars/calendars-update-solutiondata.ts` | `required` | — | — | `yes` |
| `item-cases` | Создание события с полями формы приложения Torrow (тип Time): | `node/item-cases/cases-create-extended.ts` | `required` | — | — | `yes` |
| `item-cases` | создать событие (`CaseItem`) — `client.cases.create` → `get` + сверка полей → удаление. | `node/item-cases/cases-create-item.ts` | `required` | — | — | `yes` |
| `item-cases` | Создание события с участием создателя и его личным напоминанием — `client.cases.create(item, { checkIn })`. | `node/item-cases/cases-create-with-options.ts` | `required` | — | — | `yes` |
| `item-cases` | CRUD события — `client.cases.create` → `get` → `update` → `get` → `delete`. | `node/item-cases/cases-crud.ts` | `required` | — | — | `yes` |
| `item-cases` | личный список событий — `client.cases.list` (`GET /api/v1/cases/personallist`). | `node/item-cases/cases-list-personal.ts` | `required` | — | — | `no` |
| `item-cases` | Временное событие: Date, CAS, изменение и удаление цен, очистка и no-op. | `node/item-cases/cases-patch.ts` | `required` | — | — | `yes` |
| `item-cases` | Временное событие: напоминание «за 15 минут» → перенос на час `cases.patch` → смена имени → read → cleanup. | `node/item-cases/cases-reminder-reschedule.ts` | `required` | — | — | `yes` |
| `item-cases` | Повторяемое событие по нечётным неделям: Schedules.range → отмена одного появления и перенос другого → Schedules.endAfter (закончить серию раньше); тот же Schedule у ресурсов и услуг. | `node/item-cases/cases-schedule-exceptions.ts` | `required` | — | — | `yes` |
| `item-cases` | Создание события → обновление `solutionData` → `get` + сверка полей → удаление. | `node/item-cases/cases-update-solutiondata.ts` | `required` | — | — | `yes` |
| `item-cases` | Гостевая запись на событие без входа — `cases.caseParticipationCheckIn` → токен записи → чтение и отмена участия. | `node/item-cases/event-guest-check-in.ts` | `required` | — | — | `yes` |
| `item-contacts` | Аватар контакта через `client.contacts.prepareAndUploadFiles` — создать с обрезанным аватаром → заменить фото → обрезать заново → снять. | `node/item-contacts/contacts-avatar.ts` | `required` | — | — | `yes` |
| `item-contacts` | Подтверждение адреса связи кодом: `client.contacts.sendCommunicationCode` → код из письма → | `node/item-contacts/contacts-communication-verify.ts` | `none` | — | — | `yes` |
| `item-contacts` | Создание контакта с телом «как в форме приложения Torrow», но только полями из **`ContactItemForCreateOrUpdate`** | `node/item-contacts/contacts-create-extended.ts` | `required` | — | — | `yes` |
| `item-contacts` | создание контакта — `client.contacts.create` → сверка → cleanup `delete`. | `node/item-contacts/contacts-create.ts` | `required` | — | — | `yes` |
| `item-contacts` | CRUD контакта — `client.contacts.create` → `get` → `update` → `get` → `delete`. | `node/item-contacts/contacts-crud.ts` | `required` | — | — | `yes` |
| `item-contacts` | Фото и аватар контакта загружает клиент: `client.contacts.prepareFileUploadUrls` → PUT по выданным URL → `create`. | `node/item-contacts/contacts-file-upload-urls.ts` | `required` | — | — | `yes` |
| `item-contacts` | расписание по контакту — `client.contacts.getTimetable` (`PUT .../contacts/{id}/timetable`). | `node/item-contacts/contacts-get-timetable.ts` | `required` | — | — | `no` |
| `item-contacts` | список личных контактов — `client.contacts.list`. | `node/item-contacts/contacts-list-personal.ts` | `required` | — | — | `no` |
| `item-contacts` | Временный контакт: замена каналов/визитки, CAS, очистка и no-op. | `node/item-contacts/contacts-patch.ts` | `required` | — | — | `yes` |
| `item-contacts` | Низкоуровнево (`storage`): Временный контакт: выбранная фотография, штатный null и проверка байтов. | `node/item-contacts/contacts-storage-photo-info.ts` | `required` | — | — | `yes` |
| `item-contacts` | агрегаты расписания в домене контактов — `client.contacts.getTimetableStatistics` | `node/item-contacts/contacts-timetable-statistics.ts` | `required` | — | — | `no` |
| `item-contacts` | Публичность временного контакта: create → get → updatePublicity → get → delete. | `node/item-contacts/contacts-update-publicity.ts` | `required` | — | — | `yes` |
| `item-contacts` | Создание контакта → обновление `solutionData` → `get` + сверка полей → удаление. | `node/item-contacts/contacts-update-solutiondata.ts` | `required` | — | — | `yes` |
| `item-contexts` | Создание контекста: **`name`**, **`description`**, **`color`**, пресет-иконка приложения Torrow | `node/item-contexts/contexts-create-extended.ts` | `required` | — | — | `yes` |
| `item-contexts` | Создать контекст — пресет-иконка через `prepareAndUploadFiles` → `create` → `get` + сверка → cleanup `delete`. | `node/item-contexts/contexts-create.ts` | `required` | — | — | `yes` |
| `item-contexts` | CRUD контекста — `client.contexts.create` → `get` → `update` → `get` → `delete`. | `node/item-contexts/contexts-crud.ts` | `required` | — | — | `yes` |
| `item-contexts` | список личных контекстов — `client.contexts.list`. | `node/item-contexts/contexts-list-personal.ts` | `required` | — | — | `no` |
| `item-contexts` | Временный контекст: многополевое изменение, CAS, очистка и no-op. | `node/item-contexts/contexts-patch.ts` | `required` | — | — | `yes` |
| `item-contexts` | Создание контекста → обновление `solutionData` → `get` + сверка полей → удаление. | `node/item-contexts/contexts-update-solutiondata.ts` | `required` | — | — | `yes` |
| `item-loyalty-cards` | Создание подписки менеджером программы: задаём `initialSubscription` на системе → | `node/item-loyalty-cards/loyalty-cards-create-subscription.ts` | `required` | — | — | `yes` |
| `item-loyalty-cards` | Выпуск карты клиента — temp system → `createLoyaltyCard` → cleanup. | `node/item-loyalty-cards/loyalty-cards-create.ts` | `required` | — | — | `yes` |
| `item-loyalty-cards` | Деактивация карты клиента — смена `state` через `loyalty.cards.update`. | `node/item-loyalty-cards/loyalty-cards-deactivate.ts` | `required` | — | — | `yes` |
| `item-loyalty-cards` | Персональный список карт — `client.loyalty.cards.list`. | `node/item-loyalty-cards/loyalty-cards-list-personal.ts` | `required` | — | — | `no` |
| `item-loyalty-cards` | Чтение подписок карты — владелец карты (`list` / `get`), без роли менеджера программы. | `node/item-loyalty-cards/loyalty-cards-list-subscriptions.ts` | `required` | — | — | `yes` |
| `item-loyalty-cards` | Реальная гонка: два Full GET завершаются до двух PUT с одинаковой item version. | `node/item-loyalty-cards/loyalty-cards-patch-cas.ts` | `required` | — | — | `yes` |
| `item-loyalty-cards` | Восемь root-полей карты одним PUT: readback, сохранность серверного номера, clear и восстановление связи контакта. | `node/item-loyalty-cards/loyalty-cards-patch-fields.ts` | `required` | — | — | `yes` |
| `item-loyalty-cards` | Живая приёмка картинок: шаблон → три карты, root patch, замена/очистка и сохранность bytes. | `node/item-loyalty-cards/loyalty-cards-patch-images.ts` | `required` | — | — | `yes` |
| `item-loyalty-cards` | Карта без контактных данных: `patch` без них и с первым заполнением; стереть данные `update` нельзя. | `node/item-loyalty-cards/loyalty-cards-patch-without-contact.ts` | `required` | — | — | `yes` |
| `item-loyalty-cards` | Временная карта: multi-field CAS, замена существующих подписок, no-op и очистка. | `node/item-loyalty-cards/loyalty-cards-patch.ts` | `required` | — | — | `yes` |
| `item-loyalty-cards` | Низкоуровнево (`storage`): Временная карта: отсутствие аватара, наследование изображения программы и проверка байтов. | `node/item-loyalty-cards/loyalty-cards-storage-image-info.ts` | `required` | — | — | `yes` |
| `item-loyalty-cards` | Низкоуровнево (`storage`): Создаёт временную программу и карту, проверяет четыре области изображений, затем удаляет элементы. | `node/item-loyalty-cards/loyalty-cards-storage-images-read.ts` | `required` | — | — | `yes` |
| `item-loyalty-cards` | Низкоуровнево (`storage`): Временная карта: изображение выбранной подписки, штатный null и проверка байтов. | `node/item-loyalty-cards/loyalty-cards-storage-subscription-image-info.ts` | `required` | — | — | `yes` |
| `item-loyalty-cards` | Транзакции и баланс карты — `listTransactions` + `getBalance`. | `node/item-loyalty-cards/loyalty-cards-transactions.ts` | `required` | — | — | `no` |
| `item-loyalty-cards` | Серверный номер карты: raw PUT с другим номером, null и без ключа сохраняет исходное значение. | `node/item-loyalty-cards/loyalty-cards-update-server-owned-number.ts` | `required` | — | — | `yes` |
| `item-loyalty-systems` | Операции программы лояльности по заказу по снимкам ресурсов (bookingLoyaltyTransactions) — баллы за запись. | `node/item-loyalty-systems/loyalty-systems-booking-transactions.ts` | `required` | — | — | `yes` |
| `item-loyalty-systems` | Создание программы лояльности со всеми writable-полями **`LoyaltySystemItemForCreateOrUpdate`** | `node/item-loyalty-systems/loyalty-systems-create-extended.ts` | `required` | — | — | `yes` |
| `item-loyalty-systems` | создать программу лояльности — create → get + сверка → delete. | `node/item-loyalty-systems/loyalty-systems-create.ts` | `required` | — | — | `yes` |
| `item-loyalty-systems` | CRUD программы лояльности — create (обязательные поля карт) → read → update → delete. | `node/item-loyalty-systems/loyalty-systems-crud.ts` | `required` | — | — | `yes` |
| `item-loyalty-systems` | личный список программ лояльности — `client.loyalty.systems.list`. | `node/item-loyalty-systems/loyalty-systems-list-personal.ts` | `required` | — | — | `no` |
| `item-loyalty-systems` | Временная программа лояльности: CAS и настройки будущих карт, затем очистка. | `node/item-loyalty-systems/loyalty-systems-patch.ts` | `required` | — | — | `yes` |
| `item-loyalty-systems` | Поиск карт в программе — create system → createLoyaltyCard → searchLoyaltyCards → cleanup. | `node/item-loyalty-systems/loyalty-systems-search-cards.ts` | `required` | — | — | `yes` |
| `item-loyalty-systems` | Низкоуровнево (`storage`): Временная программа: null, изображение начальной подписки и проверка его байтов. | `node/item-loyalty-systems/loyalty-systems-storage-initial-subscription-image-info.ts` | `required` | — | — | `yes` |
| `item-loyalty-systems` | Создание программы → `updateSolutionData` → get + сверка → delete. | `node/item-loyalty-systems/loyalty-systems-update-solutiondata.ts` | `required` | — | — | `yes` |
| `item-notes` | Аватар заметки через `client.notes.prepareAndUploadFiles` — текст + картинка → картинка в конец → перестановка → только текст. | `node/item-notes/notes-avatar.ts` | `required` | — | — | `yes` |
| `item-notes` | Создание заметки со всеми полями **`NoteItemForCreateOrUpdate`** | `node/item-notes/notes-create-extended.ts` | `required` | — | — | `yes` |
| `item-notes` | создать заметку — `client.notes.create` → `get` + сверка → cleanup `delete`. | `node/item-notes/notes-create.ts` | `required` | — | — | `yes` |
| `item-notes` | CRUD Markdown-заметки — create → read → update → read → delete с проверкой исходного текста. | `node/item-notes/notes-crud-markdown.ts` | `required` | — | — | `yes` |
| `item-notes` | CRUD Html-заметки — `client.notes.create` → `get` → `update` → `get` → `delete`. | `node/item-notes/notes-crud.ts` | `required` | — | — | `yes` |
| `item-notes` | Html-заметка с картинкой: `client.notes.prepareAndUploadFiles` → `create` с `image` и `files` → read/download → | `node/item-notes/notes-file-image-urls.ts` | `required` | — | — | `yes` |
| `item-notes` | Html-заметка с текстовым файлом — как в приложении Torrow: | `node/item-notes/notes-file-text-urls.ts` | `required` | — | — | `yes` |
| `item-notes` | Файлы заметки загружает клиент: `client.notes.prepareFileUploadUrls` → PUT по выданным URL → `create` / `patch`. | `node/item-notes/notes-file-upload-urls.ts` | `required` | — | — | `yes` |
| `item-notes` | личный список заметок — `client.notes.list` (`GET /api/v1/notes/personallist`). | `node/item-notes/notes-list-personal.ts` | `required` | — | — | `no` |
| `item-notes` | Временная заметка: create → patchSolutionData → проверочный GET → delete. | `node/item-notes/notes-patch-solutiondata.ts` | `required` | — | — | `yes` |
| `item-notes` | Временная заметка: смена Html на Markdown с сохранением точного текста и no-op. | `node/item-notes/notes-patch.ts` | `required` | — | — | `yes` |
| `item-notes` | Временная заметка: каналы доставки и свой cron → предупреждения о доставке → updateReminders → read → describe → cleanup. | `node/item-notes/notes-reminders-channels.ts` | `required` | — | — | `yes` |
| `item-notes` | Временная заметка: editReminders — добавить два напоминания → изменить одно по rid → удалить одно → clearReminders. | `node/item-notes/notes-reminders-edit.ts` | `required` | — | — | `yes` |
| `item-notes` | Временная заметка: повтор в обе стороны с timeZone → два повторяющихся напоминания → read → describe → create → повторная запись → cleanup. | `node/item-notes/notes-reminders-recurring.ts` | `required` | — | — | `yes` |
| `item-notes` | Низкоуровнево (`storage`): Временная заметка: выбранное вложение, штатный null и проверка скачанных байтов. | `node/item-notes/notes-storage-file-info.ts` | `required` | — | — | `yes` |
| `item-notes` | Низкоуровнево (`storage`): Временная заметка: отсутствие аватара, загрузка, чтение metadata и проверка байтов. | `node/item-notes/notes-storage-image-info-optional.ts` | `required` | — | — | `yes` |
| `item-notes` | Теги временного элемента Note: чтение → установка → полная замена → addTags / removeTags → patchTags → очистка → удаление. | `node/item-notes/notes-tags.ts` | `required` | — | — | `yes` |
| `item-notes` | Публичность временной заметки: create → get → updatePublicity → get → delete. | `node/item-notes/notes-update-publicity.ts` | `required` | — | — | `yes` |
| `item-notes` | Временная заметка: PersonalReminders → updateReminders → read → cleanup. | `node/item-notes/notes-update-reminders.ts` | `required` | — | — | `yes` |
| `item-notes` | Создание заметки → обновление `solutionData` → `get` + сверка полей → удаление. | `node/item-notes/notes-update-solutiondata.ts` | `required` | — | — | `yes` |
| `item-resources` | Поведение ресурса — create → `getBehaviorSettings` → `patchBehaviorSettings` (с `versionToCheck`) → | `node/item-resources/resource-items-behavior-settings.ts` | `required` | — | — | `yes` |
| `item-resources` | Создание ресурса со всеми persistable полями **`ResourceItemForCreateOrUpdate`** (round-trip через `get`): | `node/item-resources/resource-items-create-extended.ts` | `required` | — | — | `yes` |
| `item-resources` | создать ресурс — `client.resources.create` → `get` + сверка → удаление. | `node/item-resources/resource-items-create.ts` | `required` | — | — | `yes` |
| `item-resources` | CRUD ресурса — `client.resources.create` → `get` → `update` → `get` → `delete`. | `node/item-resources/resource-items-crud.ts` | `required` | — | — | `yes` |
| `item-resources` | Расписание ресурса — create → `getTimetable` + `getTimetableStatistics` → delete. | `node/item-resources/resource-items-get-timetable.ts` | `required` | — | — | `yes` |
| `item-resources` | личный список ресурсов — `client.resources.list`. | `node/item-resources/resource-items-list-personal.ts` | `required` | — | — | `no` |
| `item-resources` | Временный ресурс: количество, цена, надпись кнопки записи, настройки оплаты и no-op. | `node/item-resources/resource-items-patch.ts` | `required` | — | — | `yes` |
| `item-resources` | Создание ресурса → `updateSolutionData` → `get` + сверка → удаление. | `node/item-resources/resource-items-update-solutiondata.ts` | `required` | — | — | `yes` |
| `item-resources` | Воспроизводит серверный отказ: Service меняется после чтения SDK, но до PUT Resource. | `node/item-resources/resource-service-link-service-change.ts` | `required` | — | — | `yes` |
| `item-resources` | Привязать ресурс к двум услугам: первая связь, вторая, изменение количества, повтор без записи, снятие обеих. | `node/item-resources/resource-service-link.ts` | `required` | — | — | `yes` |
| `item-services` | Создать услугу салона с двумя ресурсными группами и базовым набором уведомлений, создать и изменить ресурсы | `node/item-services/service-create-with-resources.ts` | `required` | — | — | `yes` |
| `item-services` | Настройки услуги: create → чтение версии → patchBehaviorSettings → очистка полной заменой updateBehaviorSettings → delete. | `node/item-services/services-behavior-settings.ts` | `required` | — | — | `yes` |
| `item-services` | Создание услуги с полями формы приложения Torrow (тип RegisterOnTime) и | `node/item-services/services-create-extended.ts` | `required` | — | — | `yes` |
| `item-services` | создать услугу — `client.services.create` → `get` + сверка → удаление. | `node/item-services/services-create.ts` | `required` | — | — | `yes` |
| `item-services` | CRUD услуги — `client.services.create` → `get` → `update` → `get` → `delete`. | `node/item-services/services-crud.ts` | `required` | — | — | `yes` |
| `item-services` | Аватар услуги загружает клиент: `client.services.prepareFileUploadUrls` → PUT по выданному URL → `create` / `patch`. | `node/item-services/services-file-upload-urls.ts` | `required` | — | — | `yes` |
| `item-services` | личный список услуг — `client.services.list`. | `node/item-services/services-list-personal.ts` | `required` | — | — | `no` |
| `item-services` | Временная услуга: замена цен, сохранение RID и полная очистка через null и пустой settings. | `node/item-services/services-patch-price.ts` | `required` | — | — | `yes` |
| `item-services` | Временная услуга: CAS, очистка, no-op и ожидаемый конфликт устаревшей версии. | `node/item-services/services-patch.ts` | `required` | — | — | `yes` |
| `item-services` | Оплата существующей услуги: требования без обязательного контакта клиента принимаются, затем | `node/item-services/services-payment-resources.ts` | `required` | — | — | `yes` |
| `item-services` | Агрегаты расписания услуги — create → `getTimetableStatistics` → delete. | `node/item-services/services-timetable-statistics.ts` | `required` | — | — | `yes` |
| `item-services` | Изменение hideMessengerConnectUi и восстановление полного предметного снимка с CAS на временной услуге: | `node/item-services/services-update-messenger-connect-ui.ts` | `required` | — | — | `yes` |
| `item-services` | Создание услуги → `updateSolutionData` → `get` + сверка → удаление. | `node/item-services/services-update-solutiondata.ts` | `required` | — | — | `yes` |
| `item-services` | Две области Timetable: собственная серия пользователя и сохранённое событие услуги. | `node/item-services/services-user-recurring-timetable.ts` | `required` | — | — | `yes` |
| `links` | Списки личной ветки — `client.links.list` с `PlacementKind.User`: под parent и корневой (без `parentId`). | `node/links/links-list-user-root.ts` | `required` | — | — | `yes` |
| `links` | Переходы одной пары **User → Pinned → User** — `client.links.pin` / `client.links.unpin`. | `node/links/links-pin-unpin.ts` | `required` | — | — | `yes` |
| `links` | **Pinned link** — `client.links.attach` (Pinned) → `get` + `list` → `detach` → проверка отсутствия → cleanup. | `node/links/links-pinned-attach-detach.ts` | `required` | — | — | `yes` |
| `links` | Порядок дочерних элементов — `client.links.reorder`: два Pinned child → новые веса одним вызовом → | `node/links/links-reorder.ts` | `required` | — | — | `yes` |
| `links` | `client.links.update` — set/clear Pinned alias/tags, order-only, отказ User+alias. | `node/links/links-update.ts` | `required` | — | — | `yes` |
| `links` | **User link** — `client.links.attach` (User) → `get` + `list` → `detach` → проверка отсутствия → cleanup. | `node/links/links-user-attach-detach.ts` | `required` | — | — | `yes` |
| `links` | Личные представления карт лояльности под программой — `client.links.list(TorrowObjectType.LoyaltyCard, …)`. | `node/links/loyalty-cards-links-list-user.ts` | `required` | — | — | `yes` |
| `participation` | Участие: **запрос доступа** и **открытое сохранение** (не путать с `share`). | `node/participation/notes-access-flow.ts` | `required` | — | — | `yes` |
| `participation` | Участие: **ссылка управления** (так же она называется в приложении Torrow). | `node/participation/notes-control-link.ts` | `required` | — | — | `yes` |
| `participation` | Участие: **внешняя ссылка Reader** (в приложении Torrow — «получить ссылку»). | `node/participation/notes-reader-link.ts` | `required` | — | — | `yes` |
| `participation` | Участие / ссылки: **in-app «вот ссылка»** (`sendLink`) → announcement `SendLinkOfItem`. | `node/participation/notes-send-link.ts` | `required` | — | `TORROW_SHARE_READER_PROFILE_ID` | `yes` |
| `participation` | Участие: владелец **делится** заметкой (`share`) → invitee становится участником со state **`Offered`**. | `node/participation/notes-share.ts` | `required` | — | `TORROW_SHARE_READER_PROFILE_ID` | `yes` |
| `participation` | Участие / ссылки: **короткая URL элемента** (`getShortUrl`). | `node/participation/notes-short-url.ts` | `required` | — | — | `yes` |
| `profiles` | Создать Профиль телом контакта — `client.user.profiles.create` (`POST /api/v1/user/profiles`). | `node/profiles/user-profiles-add-body.ts` | `required` | — | — | `yes` |
| `profiles` | Зарегистрировать существующий контакт как Профиль — `client.user.profiles.createFromContact` | `node/profiles/user-profiles-add-by-contact-id.ts` | `required` | — | — | `yes` |
| `profiles` | Дефолтный Профиль учётной записи — `client.user.profiles.getDefault` | `node/profiles/user-profiles-default.ts` | `required` | — | — | `no` |
| `profiles` | Список Профилей учётной записи — `client.user.profiles.list` (`GET /api/v1/user/profiles`). | `node/profiles/user-profiles-list.ts` | `required` | — | — | `no` |
| `profiles` | Удалить Профиль — `client.user.profiles.delete` (`DELETE /api/v1/user/profiles/{id}`). | `node/profiles/user-profiles-remove.ts` | `required` | — | — | `yes` |
| `profiles` | Обновить свойства Профиля — `client.user.profiles.updateProfileProperties` | `node/profiles/user-profiles-update-properties.ts` | `required` | — | — | `yes` |
| `raw` | `client.raw.post` / `get` / `put` / `delete` на эфемерной заметке. | `node/raw/raw-client-verbs-demo.ts` | `required` | — | — | `yes` |
| `raw` | Низкоуровневый REST через `client.raw.get` (путь OpenAPI + query; тип ответа выводится из схемы). | `node/raw/raw-personal-list.ts` | `required` | — | — | `no` |
| `reports` | Генерация отчёта — **`client.reports.generate`** / **`generateForProfile`**. | `node/reports/reports-generate.ts` | `required` | — | — | `yes` |
| `search` | Рекомендации рядом с точкой — **`client.search.advisedItems`**. | `node/search/search-advised-items.ts` | `required` | — | — | `no` |
| `search` | Текстовый поиск контактов — **`client.search.contacts`**. | `node/search/search-contacts.ts` | `required` | — | — | `yes` |
| `user` | Привязанные способы входа — `client.user.accounts.list`. | `node/user/user-accounts-list.ts` | `required` | — | — | `no` |
| `user` | Отвязка учётной записи (способа входа): `client.user.accounts.delete({ accountType, accountName })` — без кода, | `node/user/user-accounts-unlink.ts` | `none` | — | — | `yes` |
| `user` | Подключённые календари пользователя — `client.user.calendars.list`. | `node/user/user-calendars-list.ts` | `required` | — | — | `no` |
| `user` | Счётчик пользователей — `client.user.count`. | `node/user/user-count.ts` | `none` | — | — | `no` |
| `user` | Дефолтные способы уведомлений — `client.user.notifications.listDefaultWays`. | `node/user/user-default-notification-ways.ts` | `required` | — | — | `no` |
| `user` | Дефолтный профиль: `user.profiles.createDefault` + `user.profiles.setDefault` + restore. | `node/user/user-default-profile-set.ts` | `required` | — | — | `yes` |
| `user` | Каналы доставки пользователя — `client.user.notifications.listDeliveryWays`. | `node/user/user-delivery-ways-list.ts` | `required` | — | — | `no` |
| `user` | Настройки устройства — `getDeviceSettings` → `updateDeviceSettings` → restore. | `node/user/user-device-settings.ts` | `required` | — | — | `yes` |
| `user` | Список устройств пользователя — `client.user.devices.list` (+ опционально `deleteDevice`). | `node/user/user-devices-list.ts` | `required` | — | — | `yes` |
| `user` | Карта лояльности текущего пользователя — `client.user.getLoyaltyCard`. | `node/user/user-loyalty-card.ts` | `required` | — | — | `no` |
| `user` | User preferences — `client.user.preferences.get` → `update` → `get` → restore; язык аккаунта → `withLanguage`. | `node/user/user-preferences-get-update.ts` | `required` | — | — | `yes` |
| `user` | User settings — `client.user.settings.get` → `update` → `get` → restore. | `node/user/user-settings-get-update.ts` | `required` | — | — | `yes` |
| `user` | Расписание текущего пользователя — `client.user.calendars.getTimetable`. | `node/user/user-timetable.ts` | `required` | — | — | `no` |
