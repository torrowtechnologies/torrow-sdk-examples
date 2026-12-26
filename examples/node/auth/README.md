# Примеры домена `auth` (индекс)

Runnable-сценарии логина/токенов. **Подробно о входе и сессии:** **`docs/guides/auth.md`**.  
Диаграммы и UI-сигналы: README [`@torrow/sdk-auth`](https://www.npmjs.com/package/@torrow/sdk-auth). Поля: **`mcpAuthFieldCatalog`**. Карта намерений: **`docs/agents/capability-map.md`**.

**Для своего приложения** копируй паттерн из строк **Канон**. Файлы **Low-level** / с пометкой «демо-обвязка» — не шаблон прод-входа.

### Оболочки процессов учётной записи

Вход, регистрация и удаление пользователя показаны в нескольких оболочках SDK — от прямых вызовов методов API до
одного вызова с колбэками. Папки по оболочкам; одни и те же сценарии в разных папках можно сравнить построчно.

| Папка | Оболочка | Кому подходит |
|-------|----------|---------------|
| **`raw/`** | Прямые вызовы методов API (`client.auth.*`, `client.user.*`) | Хост со своей оркестрацией |
| **`object/`** | Объекты SDK по шагам: flow входа, `TokenSession`, flow удаления | UI с экранами между шагами |
| **`functional/`** | Один вызов с колбэками: `loginWithOtp`, `session.deleteUser` | Ответ человека можно получить внутри вызова |
| **`wizard/`** | Мастера: `createLoginWizard`, `createDeleteUserWizard` — `start` / `next`, состояние через JSON | Хост без сессии между вызовами (MCP, агент) |

**`raw/`**

| Файл | Роль | Назначение |
|------|------|------------|
| **`raw/login.ts`** | Матрица | Вход существующего пользователя: `sendCode` → код → `requestToken`, `profiles.list` клиентом с Bearer, выход `revoke` с проверкой, что refresh отклонён. |
| **`raw/register-and-delete.ts`** | Матрица, самодостаточный | Новый подадрес → вход → `user.register` → `auth.refresh` → `initDelete` → неверный код (`WRONG_SESSION_ACCESS_CODE` разбирает пример) → верный код → удалён. |
| **`raw/decline-registration.ts`** | Матрица, самодостаточный | Новый подадрес → вход → отказ (не вызывать `register`) → `revoke` → очистка общим хелпером. |
| **`raw/add-account.ts`** | Матрица, самодостаточный | `accounts.initAdd` → `completeAdd`; неверный код — `WRONG_SESSION_ACCESS_CODE` разбирает пример. Новые подадреса A, B → вход A с регистрацией → занятый адрес отклонён (`AccountTaken`) → B: неверный код, затем верный → удаление пользователя. |
| **`raw/send-code.ts`** | Low-level демо | Только **`sendCode`** через `new TorrowClient({ appCredentials })`, без сессии (не канон входа). |

**`object/`**

| Файл | Роль | Назначение |
|------|------|------------|
| **`object/login.ts`** | Матрица, канон пошагового входа | `createLoginFlow`: `start` → продолжение через JSON → `complete` на новом экземпляре → `fromTokens` → `profiles.list` → `session.logout()`. |
| **`object/login-mobile-id.ts`** | Канон пошагового входа | Mobile ID, polling приложения и SMS fallback; отдельный cleanup. |
| **`object/register-user.ts`** | Канон пошаговой регистрации, **создаёт пользователя** | Вход новой учётной записи → статус **`RegistrationRequired`** → **`session.registerUser`** → `Authenticated`. Исключение из конвенции: пользователь **не удаляется** — очистка отдельным примером (§«Регистрация и очистка»). |
| **`object/register-and-delete.ts`** | Матрица, самодостаточный | Вход по шагам → статус `RegistrationRequired` → `session.registerUser` → `createDeleteUserFlow().start()` → продолжение через JSON → неверный код (`CodeInvalid`) → верный код → сессия закрыта. |
| **`object/decline-registration.ts`** | Матрица, самодостаточный | Вход по шагам → `RegistrationRequired` → отказ (не вызывать `registerUser`) → `session.logout()` → очистка общим хелпером. |
| **`object/add-account.ts`** | Матрица, самодостаточный | `session.createAddAccountFlow()`: `start` → продолжение через JSON → `complete` на новом экземпляре flow. Новые подадреса A, B → вход A с регистрацией → занятый адрес отклонён (`AccountTaken`) → B: неверный код, затем верный → удаление пользователя. |
| **`object/add-account-signed-in-address.ts`** | Самодостаточный | Привязка адреса, по которому вошли без регистрации: вход C без регистрации → пользователь A добавляет C → refresh прежней сессии C отклонён, токены стёрты. |

**`functional/`**

| Файл | Роль | Назначение |
|------|------|------------|
| **`functional/login.ts`** | Матрица, канон | **`loginWithOtp`**: `onCodeSent` + `getCode` (IMAP или stdin; при неверном коде SDK спросит снова) → `profiles.list` → `session.logout()`. |
| **`functional/login-mobile-id.ts`** | Канон | **`loginWithOtp`** + **`supportedMethods: [MtsMobileId]`**. |
| **`functional/login-with-link.ts`** | Канон | **`loginWithLink`**; **`onLink`** → authUrl. |
| **`functional/login-email-imap.ts`** | Канон API + демо IMAP | **`loginWithOtp`**; IMAP **`getCode`** — только Node-автоматизация. |
| **`functional/login-captcha.ts`** | Канон API + демо captcha | **`loginWithOtp({ captcha })`**; `randomUUID` — не для продукта. |
| **`functional/decline-registration.ts`** | Матрица, самодостаточный | **`loginWithOtp`** + **`onRegistrationRequired`** → `Decline` с кодом приложения (`RegistrationDeclined`, хранилище пусто) → очистка общим хелпером. Доводит прерванный прогон до удаления (`TORROW_REGISTER_ACCOUNT_*`). |
| **`functional/add-account.ts`** | Матрица, самодостаточный | `session.addAccount({ account, onCodeSent, getCode })`: первый `getCode` — неверный код, SDK переспрашивает с `lastError`. Новые подадреса A, B → вход A с регистрацией → занятый адрес отклонён (`AccountTaken`) → B: неверный код, затем верный → удаление пользователя. |
| **`functional/register-and-delete.ts`** | Матрица, самодостаточный | **`loginWithOtp`** + колбэк `Register` → **`session.deleteUser`**: первый `getCode` — неверный код, SDK переспрашивает с `lastError` → удалён. |
| **`functional/delete-registered-user.ts`** | Очистка, **удаляет пользователя** | Сессия из файла примера регистрации → проверка, что учётные записи тестовые → **`session.deleteUser`** (код, повтор при неверном коде, локальный выход) → файл сессии удаляется. |

### Матрица сценариев

Три сценария есть в каждой оболочке под одним именем файла — их можно сравнить построчно. Шаги и метки `step`
в JSON-логе одинаковые; различается только вызов SDK. Последняя строка — `auth/<оболочка>/<сценарий> — OK`.

| Файл | Сценарий | Метки `step` | Данные |
|------|----------|--------------|--------|
| `login.ts` | Вход существующего пользователя | `account` → `loggedIn` → `loggedOut` | учётная запись из `TORROW_AUTH_ACCOUNT_*`; ничего не создаёт |
| `register-and-delete.ts` | Новый пользователь: регистрация и удаление | `account` → `registrationRequired` → `registered` → `wrongDeleteCode` → `deleted` | новый подадрес; ничего не оставляет |
| `decline-registration.ts` | Отказ от регистрации с выходом | `account` → `registrationRequired` → `declined` → `loggedOut` → `cleanup` | новый подадрес; `cleanup` убирает учётную запись без пользователя |
| `add-account.ts` | Добавление способа входа | `account` → `addRejected` → `addCodeSent` → `wrongAddCode` → `added` → `deleted` | два новых подадреса; ничего не оставляет |

| Шаг | `raw/` | `object/` | `functional/` | `wizard/` |
|-----|--------|-----------|---------------|-----------|
| код входа | `auth.sendCode` → `auth.requestToken` | `createLoginFlow().start` → `complete` | `loginWithOtp({ getCode })` | `login.start({ account })` → `next({ code })` |
| «нужна регистрация» | `readAccessTokenIdentity` без `userid` | `session.status === RegistrationRequired` | вызван `onRegistrationRequired` | шаг `Registration` |
| регистрация | `user.register` → `auth.refresh` | `session.registerUser(input)` | колбэк → `Register` | `next({ registration: Register })` → `Completed { registered: true }` |
| отказ и выход | `auth.revoke(refresh)` | `session.logout()` | колбэк → `Decline` (SDK делает `logout`) | `next({ registration: Decline })` (мастер отзывает refresh) |
| удаление | `user.initDelete` → `user.completeDelete` | `session.createDeleteUserFlow()` → `start` / `complete` | `session.deleteUser({ getCode })` | `createDeleteUserWizard({ client }).start()` (клиент сессии входа или ключ интеграции) → `next({ code })` |
| неверный код удаления | `WRONG_SESSION_ACCESS_CODE` разбирает пример | `OtpErrorReason.CodeInvalid` | `getCode` снова с `lastError` | шаг `DeleteCode` с `lastError: CodeInvalid` |
| добавление учётной записи | `user.accounts.initAdd` → `completeAdd` | `session.createAddAccountFlow()` → `start` / `complete` | `session.addAccount({ getCode })` | `createAddAccountWizard({ client })` по ключу интеграции: `start({ account })` → `next({ code })` |
| отвязка учётной записи | вне матрицы: `user.accounts.delete` — пример `user/user-accounts-unlink.ts` | | | |

**`wizard/`**

| Файл | Роль | Назначение |
|------|------|------------|
| **`wizard/login.ts`** | Матрица, канон мастера входа | `createLoginWizard`: `start` → шаг `LoginCode` → `next(state, { code })` → `Completed` → `openSession(state)` → `profiles.list` → `session.logout()`; состояние между шагами — через JSON. |
| **`wizard/register-and-delete.ts`** | Матрица, самодостаточный | Мастер входа: код → шаг `Registration` → `Register` → `Completed { registered: true }` → `openSession` → `createDeleteUserWizard({ client: session.client }).start()` (мастер — новый на каждый шаг) → неверный код (`lastError: CodeInvalid`) → `{ resendCode: true }` → живой шаг `Waiting` (лимит отправки) → код из нового письма → `Completed { deletedCount }`. |
| **`wizard/decline-registration.ts`** | Матрица, самодостаточный | Шаг `Registration` → `Decline` → `Failed` / `RegistrationDeclined` (мастер отозвал refresh) → очистка самими мастерами: живой шаг `Waiting` по лимиту кода. |
| **`wizard/add-account.ts`** | Матрица, самодостаточный | По ключу интеграции, как у хоста MCP: пользователь выпускает ключ, дальше `createAddAccountWizard({ client })` — мастер на каждый шаг, состояние через JSON; `Failed` / `AccountTaken` для занятого адреса; удаление пользователя тем же ключом. |
| **`wizard/delete-code-attempts.ts`** | Самодостаточный | Мастер удаления: три неверных кода → `Failed` / `CodeAttemptsExceeded` (пользователь не удалён) → новый процесс (`Waiting` по лимиту) → удаление. |

### Сессия и справочники (корень `auth/`)

| Файл | Роль | Назначение |
|------|------|------------|
| **`auth-connect.ts`** | Канон | **`TorrowAuth.connect`** + **`FileTokenStorage`**; **`session.status`**. |
| **`auth-logout.ts`** | Канон | **`session.logout()`**. |
| **`auth-from-tokens.ts`** | Канон API + демо источника | **`fromTokens`**; файл сессии = stand-in «токенов от хоста». |
| **`auth-401-refresh-retry.ts`** | Канон поведения + демо JWT | default **`refreshOnUnauthorized`**; фейковый JWT — только демо. |
| **`auth-refresh.ts`** | Advanced / редко нужен | Явный **`session.refresh()`** (обычно хватает ensureFresh / 401-retry). |
| **`auth-anonymous-public-service.ts`** | Канон API + демо CRUD | гостевой **`new TorrowClient()`**; create/delete услуги — обвязка. |
| **`auth-account-countries.ts`** | Канон, без сети | Справочник стран экрана входа: список, поиск, страна по локали, разбор номера, **`buildPhoneAccountName`**, правило региона (**`resolveAccountRegionStorageId`**). |

## Не путать

Для телефона порядок `supportedMethods` имеет значение. Предпочтительный порядок:

```ts
import { VerificationMethod } from "@torrow/sdk-client";

supportedMethods: [
  VerificationMethod.TelegramGateway,
  VerificationMethod.MtsMobileId,
  VerificationMethod.Sms,
],
```

Указывайте только способы, которые приложение умеет обрабатывать. `functional/login.ts` использует этот порядок для Phone; для Email список не задаётся. `object/login.ts` демонстрирует classic OTP без polling Mobile ID и использует `TelegramGateway`, `Sms`. Специализированные Mobile ID-примеры задают собственный список для своего сценария. Фактический способ смотрите в `usedMethod`.

| Это | Не это |
|-----|--------|
| **`client.auth.sendCode`** — логин пользователя | **`client.contacts.sendCommunicationCode`** — канал контакта |
| **`TelegramGateway`** — OTP-код в Telegram | **`loginWithLink`** deep-link (код не вводить) |
| Гостевой **`securityToken`** (query/тело) | Bearer access (`TokenSession` / файл) |

Гость: **`examples/browser/guest-order/`** + capability-map «Гостевой доступ». Флоу: **`docs/guides/auth.md`**.

## Регистрация и очистка

Живой прогон регистрации создаёт **реального** пользователя, поэтому всегда идёт парой: регистрация → проверка → удаление.

**Самодостаточные примеры** сами создают тестового пользователя на новом подадресе и сами его удаляют
(`session.deleteUser` удаляет пользователя и **все** его учётные записи):

```bash
# матрица: <оболочка> — raw | object | functional | wizard
npx tsx --env-file=.env examples/node/auth/<оболочка>/register-and-delete.ts    # регистрация → удаление
npx tsx --env-file=.env examples/node/auth/<оболочка>/decline-registration.ts   # отказ → выход → очистка
npx tsx --env-file=.env examples/node/booking/via-wizard/register-on-booking.ts  # регистрация при записи
```

Отказ от регистрации оставляет на сервере учётную запись без пользователя: удалить её напрямую нельзя, удаление
требует пользователя. Поэтому `decline-registration` после отказа входит снова, регистрирует и удаляет
пользователя общим хелпером `cleanupTestAccount` (`_shared/test-user.ts`; в `wizard/` — самими мастерами) — учётная
запись уходит вместе с ним. Если любой из этих примеров прервался, повторный запуск
`functional/decline-registration.ts` с `TORROW_REGISTER_ACCOUNT_NAME=<адрес из лога>` и
`TORROW_REGISTER_ACCOUNT_TYPE=Email` доведёт очистку до конца.

Сервер не отправляет новый код той же учётной записи чаще раза в ~30 секунд (`CodeRequestLimitExceeded` с
`retryAfterSeconds`); примеры, которые входят одной учётной записью дважды, ждут по `retryAfterSeconds`
(`withCodeRequestBackoff` в `_shared/test-user.ts`; в SDK retry нет — это задача приложения).

Пара примеров ниже оставляет пользователя между запусками — для ручной проверки.

**Тестовая учётная запись.** Нужен адрес или номер, которым ещё не входили в Torrow. Удобнее всего — подадрес
IMAP-ящика: `local+sdkreg<цифры>@domain`. Почтовый сервис доставляет такие письма в основной ящик `local@domain`
(отдельный ящик и пароль не нужны; mail.ru, Gmail и Yandex это поддерживают), поэтому коды входа и удаления читаются
через тот же `TORROW_IMAP_*`. Учётная запись Torrow у подадреса своя, без пароля — вход только по коду.

**1. Регистрация.**

```bash
npx tsx --env-file=.env examples/node/auth/object/register-user.ts
```

Без `TORROW_REGISTER_ACCOUNT_NAME` пример сам берёт новый подадрес `TORROW_IMAP_USER` (метка `sdkreg` + время) и
печатает его в шаге `login`. Ожидаемо: `status` → `registrationRequired`, `register` → `Registered`, `verify` →
`authenticated` и не меньше одного профиля, в конце `object/register-user — OK`. Сессия сохраняется в
`examples/.torrow-register-session.json` (в `.gitignore`).

**2. Повторный запуск (идемпотентность).** Тот же запуск поднимает сессию из файла: `status` сразу `authenticated`,
шаг `register` пропускается. Пока файл сессии есть, новая учётная запись **не** создаётся.

**3. Очистка.**

```bash
npx tsx --env-file=.env examples/node/auth/functional/delete-registered-user.ts
```

Код удаления сервер шлёт на учётную запись пользователя (телефон, если есть, иначе email) — для подадреса он приходит
в тот же IMAP-ящик. Ожидаемо: `accounts` — только тестовые учётные записи, `deleted` с `deletedCount ≥ 1` и
`status` `unauthenticated`, файл сессии удалён, `functional/delete-registered-user — OK`. Сервер удаляет все учётные записи пользователя и самого
пользователя — необратимо. Пример откажется удалять, если хоть одна учётная запись не тестовая (не подадрес
`TORROW_IMAP_USER` с меткой `sdkreg` и не `TORROW_REGISTER_ACCOUNT_NAME`).

**Если файл сессии потерян**, а тестовый пользователь остался: войти той же учётной записью в файл сессии регистрации
и запустить очистку:

```bash
TORROW_AUTH_ACCOUNT_TYPE=Email TORROW_AUTH_ACCOUNT_NAME='local+sdkreg<цифры>@domain' \
TORROW_TOKEN_FILE=examples/.torrow-register-session.json \
  npx tsx --env-file=.env examples/node/auth/functional/login-email-imap.ts
npx tsx --env-file=.env examples/node/auth/functional/delete-registered-user.ts
```

Точный адрес — в выводе шага `login` прогона регистрации.

**Телефон.** `TORROW_REGISTER_ACCOUNT_NAME=+7…` + `TORROW_REGISTER_ACCOUNT_TYPE=Phone`: коды входа и удаления
вводятся в stdin. Номер после удаления снова свободен для регистрации.

**Ограничения.** Не больше 10 кодов удаления на учётную запись в сутки; код живёт 10 минут, 3 попытки. Неверный код
сервер возвращает как HTTP 500 с `WRONG_SESSION_ACCESS_CODE` — SDK классифицирует его как `OtpErrorReason.CodeInvalid` — ту же причину, что у неверного кода входа.
После удаления старый refresh-токен не работает (`OBJECT_NOT_FOUND_BY_PARAMS`). Регион
учётной записи (`TORROW_AUTH_COUNTRY`) фиксируется при первом входе — для проверки другого региона нужна новая
учётная запись.

## Переменные окружения

| Переменная | Назначение |
|------------|------------|
| **`TORROW_CLIENT_ID`** / **`TORROW_CLIENT_SECRET`** | App Basic (`app`) |
| **`TORROW_AUTH_ACCOUNT_NAME`** | Телефон или email для OTP |
| **`TORROW_AUTH_ACCOUNT_TYPE`** | **Обязателен** для OTP/`sendCode`: `Phone` \| `Email` (без эвристики) |
| **`TORROW_AUTH_COUNTRY`** | ISO-код страны (`RU`, `KZ`, …) → регион новой учётной записи. Без него: телефон — по номеру, email — `70` **навсегда** (регион фиксируется при первом входе). Приоритетнее него — **`TORROW_AUTH_REGION_STORAGE_ID`** |
| **`TORROW_REGISTER_ACCOUNT_NAME`** / **`TORROW_REGISTER_ACCOUNT_TYPE`** | Учётная запись тестового пользователя для **`object/register-user.ts`**, **`functional/decline-registration.ts`**, **`object/register-and-delete.ts`** (в т. ч. повтор после прерванного прогона); без них — новый подадрес `TORROW_IMAP_USER` (`local+sdkreg<время>@domain`) |
| **`TORROW_REGISTER_TOKEN_FILE`** | JSON сессии примеров регистрации и очистки (иначе `examples/.torrow-register-session.json`) |
| **`TORROW_TOKEN_FILE`** | JSON сессии (иначе `examples/.torrow-session.json`) |
| **`TORROW_DEVICE_ID`** / **`TORROW_AUTH_DEVICE_TYPE`** | device |
| **`TORROW_ACCESS_TOKEN`** / **`TORROW_REFRESH_TOKEN`** | Low-level / другие сценарии (не **`auth-from-tokens`**: там снимок файла) |
| **`TORROW_IMAP_*`** | Email OTP в **`functional/login-email-imap.ts`** |

**Шлюз API** не через env: дефолт **`https://torrow.net`**; стенд — **`TorrowClientConfig.baseUrl`**.

Критично для **email + IMAP**: **`TORROW_AUTH_ACCOUNT_NAME`** ≡ **`TORROW_IMAP_USER`** (или его подадрес `local+tag@domain`).

## Запуск

Из корня (с `.env`): см. **`examples/README.md`**. Метаданные: **`examples/index.json`** (`auth.*`).

Запуск: `npx tsx examples/node/auth/object/login.ts` или `npx tsx examples/node/auth/object/login-mobile-id.ts`. Примеры выполняют реальные auth-запросы, не используют TORROW_TOKEN_FILE и не печатают токены/OTP/challenge. Первый выполняет одну попытку завершения, второй явно управляет ожиданием. IMAP-пример сохраняет режим управляемой сессии.
