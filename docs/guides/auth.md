# Аутентификация и сессия

Пакет **`@torrow/sdk-auth`**: фасад **`TorrowAuth`** + **`TokenSession`** поверх **`@torrow/sdk-client`**.  
Карта намерений: **`docs/agents/capability-map.md`** (§Auth). Поля/MCP: **`mcpAuthFieldCatalog`** (`@torrow/sdk-docs`).

**Диаграммы (flowchart / sequence) и полная таблица UI-сигналов** — в README пакета [`@torrow/sdk-auth`](https://www.npmjs.com/package/@torrow/sdk-auth): §«Три пути входа», §«Сигналы UI», §«Sequence: …», §«Целевой клиентский код». Здесь — сборка подсистемы, режимы, антипаттерны и роли примеров **без** копипасты mermaid.

Примеры: **`examples/node/auth/`** (индекс файлов/env — **`examples/node/auth/README.md`**). Domain-примеры с сессией: **`openExampleAuthSession`** — **`examples/node/_shared/README.md`**.

---

## Модель

| Понятие | Смысл |
|---------|--------|
| **`TorrowAuth`** | Точка входа: `connect` / `loginWithOtp` / `loginWithLink` / `fromTokens` / `createLoginWizard` / `createDeleteUserWizard` / `createLoginFlow` |
| **`AuthOptions`** | Одна форма опций сессии (`connect`, `login*`, `fromTokens`, `TokenSession.open`); все поля необязательны: `tokenStorage` (по умолчанию в памяти), `deviceInfo` (`deviceId` SDK генерирует и сохраняет в снимке), `appCredentials` (по умолчанию `DEFAULT_APP_CREDENTIALS`), `splitTokens` |
| **`LoginFlow`** | `TorrowAuth.createLoginFlow`: start/complete без storage, callbacks, polling, refresh или retry; challenge переносит приложение. Это и есть движок входа: `loginWithOtp`, `loginWithLink` и мастер входа построены на нём (одна реализация протокола) |
| **`TokenSession`** | Persist, проактивный refresh, single-flight, `status` / `onStatusChange` / `logout` / `clearTokens` |
| **`TokenStorage`** | `FileTokenStorage` / `MemoryTokenStorage` / `LocalStorageTokenStorage` |
| **`AuthResult`** | `{ client, session }` |

**`session.status`:** `authenticated` \| `registrationRequired` \| `unauthenticated` \| `expired` \| `reconnecting`
(временный сбой refresh: токены целы, вход не нужен).  
**Не путать** `unauthenticated` с гостевым **`new TorrowClient()`** (клиент без сессии / без Bearer).

**Вне пакета (app / examples):** IMAP, stdin, captcha-UI, чтение `process.env`, формы ввода кода.

Low-level без оркестрации: **`TorrowClient.auth`** (`sendCode`, `requestToken`, `refresh(refreshToken)`, `revoke(refreshToken)`, `createSession`) — отдельный HTTP **без** user Bearer (нет рекурсии с `getAccessToken`); Basic — `TorrowClientConfig.appCredentials` (неполная пара — `InvalidInput`).

---

## Три пути

| Кто | Путь | Токены |
|-----|------|--------|
| Приложение (SPA, CLI, мобильное) | `TorrowAuth.connect` → при `Unauthenticated` / `Expired` → `TorrowAuth.loginWithOtp` (или `loginWithLink`) | в `tokenStorage` сессии |
| Агент / MCP | `TorrowAuth.createLoginWizard`: шаги — данные без секретов (их можно отдать агенту целиком, введённый код в `serverError` не попадает), токены хосту — `takeTokens(state)` | у хоста |
| Бэкенд, интеграция | клиент на пользователя: `new TorrowClient({ getAccessToken })` (токены обновляет хост) или `new TorrowClient({ apiKey })` (ключ `client.apiKeys.create`, Bearer `tk_…` без refresh); либо `TorrowAuth.fromTokens({ tokens, tokenStorage })` с хранилищем по ключу пользователя — refresh делает SDK. Общих сессий между пользователями нет | у бэкенда |

Код каждого пути — README [`@torrow/sdk-auth`](https://www.npmjs.com/package/@torrow/sdk-auth) §«Три пути входа». `apiKey` и `getAccessToken` вместе — `InvalidInput` из конструктора `TorrowClient`.

| Сценарий | API |
|----------|-----|
| Restore из storage | `TorrowAuth.connect` |
| OTP phone/email (+ Mobile ID) | `TorrowAuth.loginWithOtp` |
| Раздельные OTP-запросы без сессии | `TorrowAuth.createLoginFlow`; контракт и cleanup — package README §«Пошаговый OTP без пользовательской сессии» |
| Telegram deep-link | `TorrowAuth.loginWithLink` + `onLink` |
| Токены от хоста (виджет) | `TorrowAuth.fromTokens` |
| Новая учётная запись без пользователя | статус `RegistrationRequired` → `session.registerUser`, или `onRegistrationRequired` во входе (§7) |
| Удалить личный кабинет | `session.deleteUser` или `session.createDeleteUserFlow()` (§9) |
| Хост без сессии между вызовами (MCP, агент): вход и удаление шагами | `TorrowAuth.createLoginWizard` / `createDeleteUserWizard` (§10) |
| Публичное чтение без входа | гостевой `new TorrowClient()` |

Типичный старт приложения: **`connect`** → при `Unauthenticated` / `Expired` → **`loginWithOtp`** или
**`loginWithLink`**; при `RegistrationRequired` → решение приложения: регистрация (§7) или `logout`.

---

## 1. Restore (`connect`) → при необходимости login

| Шаг | SDK | Примечание |
|-----|-----|------------|
| Загрузить storage | `TorrowAuth.connect({ tokenStorage?, deviceInfo?, appCredentials?, … })` | Access свежий → `authenticated` |
| Refresh | внутри `connect` / позже `session.refresh()` | Нужен refresh + app Basic на `/api/v1/auth/*` |
| Нет токенов | `status: unauthenticated` | Дальше OTP или link |
| Пример | **`examples/node/auth/auth-connect.ts`** | |

Детали sequence: package README §«Sequence: connect / refresh / 401 / logout».

---

## 2. OTP (`loginWithOtp`)

| Шаг | SDK | Кто |
|-----|-----|-----|
| Старт | `loginWithOtp({ …base, account, onCodeSent, getCode })` | App |
| После `sendCode` | `onCodeSent(challenge)` — `LoginChallenge`: `usedMethod`, `codeLength`, `accountName`, срок, попытки | App рисует UI |
| Classic Sms / FlashCall / TelegramGateway / Email | `getCode({ challenge, attemptsLeft?, lastError? })` → код; при неверном коде (`CodeInvalid`) SDK спрашивает снова, пока есть попытки | App |
| Mobile ID (`usedMethod === MtsMobileId`) | poll внутри SDK (тот же движок, что у `createLoginFlow`); keypad нет на happy-path; срок подтверждения истёк — `CodeExpired` | `AwaitingSmsCode` — SMS fallback той же auth-сессии, если Mobile ID не удалось завершить; тогда `getCode` |
| Готово | persist + `{ client, session }` | |

UI-сигналы: package README §«Сигналы UI». Sequence: §«Sequence: OTP (`loginWithOtp`)».

Порядок **`supportedMethods`** имеет значение. Предпочтительный порядок для телефона: **`TelegramGateway` → `MtsMobileId` → `Sms`**. Включайте только способы, которые приложение умеет обрабатывать; пример classic OTP без polling Mobile ID использует `TelegramGateway` → `Sms`. **`preferredMethod`** — отдельное пожелание; фактический способ сервер возвращает в **`usedMethod`**.

Примеры: **`functional/login.ts`**, Mobile ID **`functional/login-mobile-id.ts`**, IMAP-демо **`functional/login-email-imap.ts`** (не шаблон UI).

### Ошибки кода подтверждения

Код входа и код удаления пользователя (§9) отказывают одинаково: `TorrowSdkError` с доменом `Otp` и причиной
`OtpErrorReason`. Классификация — по имени ошибки сервера, не по HTTP-статусу. Какой это код, говорят `operation` и
`failureAt`.

Когда можно отправить код снова, говорит продолжение кода — `challenge.nextSendAtMs` (общая часть `CodeChallenge`
входа и удаления), если сервер сообщил срок. Отказ лимита отправки несёт тот же момент в `detail.nextSendAtMs`: сервер
присылает только длительность (`minutes` / `seconds`), момент SDK считает от получения отказа.

| Причина | Категория | Имена ошибок сервера | Что делать |
|---------|-----------|----------------------|------------|
| `CodeInvalid` | `InvalidInput` | `WRONG_SESSION_ACCESS_CODE`, `INCORRECT_ACCESS_CODE` | ввести код снова; остаток — `detail.attemptsLeft`, если сервер его дал |
| `CodeAttemptsExceeded` | `InvalidState` | `EXCEEDED_ATTEMPTS_COUNT`, `TOO_MUCH_ATTEMPTS` | отправить новый код |
| `CodeExpired` | `InvalidState` | `SESSION_LIFETIME_IS_EXPIRED`, `EXCEEDED_USAGE_COUNT` | отправить новый код |
| `CodeRequestLimitExceeded` | `RateLimited` | `CODE_REQUEST_LIMIT_EXCEEDED` | ждать `detail.retryAfterSeconds`; момент — `detail.nextSendAtMs` (оба — только с подсказкой сервера) |
| `CaptchaFailed` | `InvalidInput` | `CAPTCHA_VALIDATION_ERROR`, `CAPTCHA_VALIDATION_FAILED` | отправить код заново с новым ответом captcha |
| `InvalidRegion` | `InvalidInput` | `INVALID_ACCOUNT_REGION` | проверить `regionStorageId` / `country` (настройка приложения) |

---

## 3. Telegram deep-link (`loginWithLink`)

| Шаг | SDK |
|-----|-----|
| Старт | `loginWithLink({ …base, onLink })` |
| UI | `onLink(authUrl)` → QR / открыть Telegram (**код OTP не вводить**) |
| Poll | внутри SDK до `TokenReady` |

Пример: **`functional/login-with-link.ts`**. Sequence: package §«Sequence: Telegram (`loginWithLink`)».

**Не путать** с **`VerificationMethod` / `TelegramGateway`** (OTP-код в Telegram при classic `loginWithOtp`).

---

## 4. Токены от хоста (`fromTokens`)

Хост отдаёт токены → `TorrowAuth.fromTokens({ tokens })` → persist → дальше как connect (refresh / 401).
`tokens` — `AuthTokens` (`accessToken`, `refreshToken?`, `accessExpiresAtMs?`), одна форма токенов SDK: итог
пошагового входа (`createLoginFlow.complete`) и ответ колбэка `reissueTokens` передаются сюда без пересчёта.  
При `expired` / `unauthenticated` без refresh — App просит хост снова залогинить.

Пример: **`auth-from-tokens.ts`**. Sequence: package §«Sequence: fromTokens + onStatusChange».

---

## 5. Lifecycle: refresh / 401 / logout

| Поведение | Где |
|-----------|-----|
| Проактивный refresh по TTL | `TokenSession` (ensure fresh); срок — `accessExpiresAtMs` (от сервера / хоста), `exp` JWT — запасной |
| 401 → refresh → retry once | **`refreshOnUnauthorized`** default **true** (opt-out `false`); пачка параллельных 401 → один refresh (повтор с уже обновлённым access) |
| 401 без refresh-токена / refresh не удался | исходный 401 → `TorrowSdkError` `AuthenticationRequired`, `http.status: 401` |
| Отказ refresh | токены стираются только при категории `AuthenticationRequired` (HTTP 401, `TOKEN_REQUEST_VALIDATION_ERROR`, `ACCOUNT_DELETED`); иначе остаются, статус `reconnecting`, если access истёк (`onRefreshFailure` переопределяет) |
| Таймаут, отмена | refresh и revoke под замком с таймаутом (`timeoutMs`, по умолчанию 30 с); ожидание замка отменяется сигналом запроса |
| Несколько процессов / вкладок | перед refresh и очисткой `TokenStorage` перечитывается: чужие обновлённые токены принимаются |
| Явный refresh | `session.refresh()` — advanced; пример **`auth-refresh.ts`** |
| 401 с access **без `userid`** | Без refresh и повтора: учётной записи нужна регистрация (§7) |
| Выход | `session.logout()` — revoke + clear storage + `onStatusChange("unauthenticated")`; **`auth-logout.ts`** |
| Демо 401-retry | **`auth-401-refresh-retry.ts`** (фейковый JWT — только демо) |

**`@torrow/sdk-client` сам 401 не ретраит** — без `@torrow/sdk-auth` (или своего слоя) retry нет.

---

## 6. Гостевой клиент

`new TorrowClient({ userAgent?, timeoutMs? })` (`@torrow/sdk-client`) — клиент без Bearer. Для публичных GET (например услуга с `PublicAvailable`) и гостевого `securityToken`.
Пример-обвязка: **`auth-anonymous-public-service.ts`**.

---

## 7. Регистрация пользователя

Первый вход с новым телефоном или email создаёт **учётную запись без пользователя**: access не содержит claim
`userid`, пользовательские эндпоинты отвечают 401 `INSUFFICIENT_AUTH_INFORMATION`, а `session.status` =
**`RegistrationRequired`**. Статус живой: после `registerUser` он сам становится `Authenticated` (`onStatusChange`),
после `connect` прерванная регистрация видна сразу. Намерения «Войти» / «Зарегистрироваться» в SDK нет: что делать
(экраны регистрации, `logout`, диалог) — решает приложение.

| Шаг | SDK |
|-----|-----|
| Одним вызовом входа | `loginWithOtp` / `loginWithLink` с `onRegistrationRequired: (ctx) => ({ kind: RegistrationDecisionKind.Register, input })` или `{ kind: Decline, declineCode }` — `registerUser` вызывает SDK; отказ → `logout` + `Cancelled` / `RegistrationDeclined` |
| Сигнал | `session.status === TokenSessionStatus.RegistrationRequired` (свежий access без `userid`); непрозрачный токен хоста — `Authenticated` |
| Узнать статус (без сети) | один сигнал — `session.status`; без sdk-auth — `readAccessTokenIdentity(accessToken).registrationStatus` (`Registered` / `NotRegistered` / `Unknown`) |
| Зарегистрировать | `session.registerUser({ agreement: { accepted: true }, profile, language?, timeZone?, applicationUsageType?, placeId?, attribution? })` |
| Внутри | `client.user.register` → refresh (без refresh-токена — колбэк хоста `reissueTokens`) → проверка `userid` → `profiles.list()` |
| Повтор | `ACCOUNT_ALREADY_HAS_USER` → `AlreadyRegistered` (токен всё равно обновляется) |

- **Согласие** подтверждает UI приложения; на сервер оно не передаётся — сервер сам фиксирует время согласия.
- **Язык** → шаблон начального пространства: сервер ищет его по точному совпадению и резервного не имеет, поэтому
  SDK отправляет только `ru` / `en` / `es` / `zh` (`normalizeRegistrationLanguage`, остальное → `ru`). Часовой пояс
  по умолчанию — по языку (Москва, Лондон, Пекин, Мадрид).
- **Пустые профили** после регистрации → `InvalidState` / `RegistrationIncomplete`; повтор не поможет.
- **401 без `userid`** не вызывает refresh (новый токен тоже был бы без `userid`): 401 возвращается сразу.
- Ошибка после регистрации несёт effect `RegisterUser: Applied` — повторять регистрацию не нужно, нужен только
  новый токен.

**Когда какой путь.** Колбэк `onRegistrationRequired` — когда решение принимается в момент входа (одна форма,
регистрация «на лету» при записи на услугу). Статус `RegistrationRequired` + `registerUser` — для многоэкранной
регистрации, `connect` / `fromTokens` и прерванной регистрации. Отказ (`Decline`) оставляет на сервере учётную запись
без пользователя: удалить её можно, только зарегистрировав и удалив пользователя (§9).

Примеры: **`functional/decline-registration.ts`** (колбэк: отказ → регистрация → удаление, самодостаточный);
**`object/register-user.ts`** (по шагам; создаёт пользователя и не удаляет его, очистка —
**`functional/delete-registered-user.ts`**); **`booking/via-wizard/register-on-booking.ts`** (гость → `AuthRequired` →
регистрация при записи). Порядок живого прогона — **`examples/node/auth/README.md`** §«Регистрация и очистка».

---

## 8. Регион учётной записи

Регион (`regionStorageId`) задаётся при **первом** `sendCode` / создании auth-сессии и сохраняется в учётной записи
**навсегда** — регистрация его не меняет. Правило SDK (`resolveAccountRegionStorageId`): явный `regionStorageId` →
`account.country` (`country` у `loginWithLink`) → для телефона страна по номеру (`+7 6xx/7xx` — Казахстан, 71) →
`70`. Неизвестная страна → `InvalidInput` до запроса.

- **Email:** страну по адресу не определить — без `country` регион будет `70` навсегда. Показывайте выбор страны,
  заполненный `defaultAccountCountry(navigator.language)`.
- **Экран входа:** `listAccountCountries({ language })` (флаг, название на языке UI, `+код`),
  `searchAccountCountries`, `parsePhoneAccount` для вставленного полного номера (с `+` или с восьмёркой вместо `+7`),
  `buildPhoneAccountName(country, national)`.
- Регион должен быть настроен на сервере; иначе `sendCode` падает внутренней ошибкой — обход: явный
  `regionStorageId`.

Пример: **`auth-account-countries.ts`** (без сети); browser **`spa-auth`**.

---

## 9. Удаление пользователя («удалить личный кабинет»)

Сервер удаляет **все** учётные записи пользователя, затем самого пользователя; отменить нельзя. Подтверждение
намерения («Вы уверены?») — экран приложения: флага `confirm` в SDK нет.

| Форма | SDK |
|-------|-----|
| Одним вызовом | `session.deleteUser({ onCodeSent, getCode, signal })` — `start` → `onCodeSent(challenge)` → `getCode({ challenge, attemptsLeft, lastError })` → `complete`; неверный код спрашивается снова, пока есть попытки |
| По шагам (экраны, перезагрузка) | `session.createDeleteUserFlow()`: `start()` → сериализуемый `DeleteUserChallenge` (`sessionId`, `accountType`/`accountName` — куда ушёл код, телефон приоритетнее email; `codeLength` 4/6; `expiresAtMs`; `attempts`) → `complete({ challenge, code })` на любом экземпляре flow (продолжение — как у входа, общая часть `CodeChallenge`) |
| После успеха | сессия закрыта, токены и хранилище очищены, статус `Unauthenticated`; refresh не отзывается — старый refresh-токен сервер уже не принимает |

Ошибки (`TorrowSdkError`). Отказы кода — домен `Otp`, те же причины, что у кода входа (§«Ошибки кода
подтверждения» в §2); `DeletionPartial` — домен `AuthSession`:

| Причина | Категория | Что делать |
|---------|-----------|------------|
| `Otp` / `CodeInvalid` | `InvalidInput` | ввести код снова; остаток — `detail.attemptsLeft` (сервер отвечает HTTP 500 `WRONG_SESSION_ACCESS_CODE`) |
| `Otp` / `CodeAttemptsExceeded` | `InvalidState` | новый `start` (3 попытки на код) |
| `Otp` / `CodeExpired` | `InvalidState` | код истёк (10 мин) или использован — новый `start` |
| `Otp` / `CodeRequestLimitExceeded` | `RateLimited` | ждать `retryAfterSeconds` / до `nextSendAtMs` (до 10 кодов в сутки) |
| `AuthSession` / `DeletionPartial` | `InvalidState` | учётные записи удалены, пользователь — нет; повтор не поможет, нужна поддержка |

Effects: отказ по коду — `DeleteUser: NotApplied`; прочие ошибки после отправки — `Unknown` (не повторять вслепую).
Примеры: **`object/register-and-delete.ts`** (по шагам), **`functional/delete-registered-user.ts`** (одним вызовом).

### Пользователь ≠ учётная запись: удалить пользователя или отвязать способ входа

**Учётная запись** — способ входа (телефон, email, Telegram, MAX); **пользователь** — владелец профилей и элементов. У
пользователя бывает несколько учётных записей; вход любой из них даёт того же пользователя.

| Намерение | Операция | Что исчезает |
|-----------|----------|--------------|
| «Удалить аккаунт» / «удалить личный кабинет» в UI приложения | удаление пользователя (§9, мастер §10) | пользователь и **все** его учётные записи |
| «Убрать способ входа», «отвязать email / телефон» | `client.user.accounts.delete({ accountType, accountName })` — без кода, работает и по ключу интеграции | одна учётная запись; пользователь остаётся |
| «Сменить email / телефон» | добавить новую учётную запись, затем отвязать старую | — (смены «на месте» на сервере нет) |

Отказы отвязки — домен `Account` (`AccountErrorReason`): `LastAccount` (последнюю отвязать нельзя — удаляется только
пользователь), `AccountAlreadyRemoved`, `NotOwnAccount`. Отвязка учётной записи **текущего входа** завершает
сессию: следующий refresh сервер отклоняет (`TOKEN_REQUEST_VALIDATION_ERROR` или `ACCOUNT_DELETED`), сессия стирает
токены (статус `Unauthenticated`); выданный access действует до своего срока. Ключи интеграции отвязка не отзывает.

**Добавление учётной записи** — код уходит на добавляемый телефон или email (Telegram и MAX привязывает бот, SDK их
отклоняет до запроса). Токены и сессия не меняются.

| Форма | SDK |
|-------|-----|
| Одним вызовом | `session.addAccount({ account, onCodeSent, getCode, signal })` — неверный код спрашивается снова, пока есть попытки; итог — добавленная `Account` |
| По шагам | `session.createAddAccountFlow()`: `start({ account, language? })` (`account` — как у входа, регион из `country`) → сериализуемый `AddAccountChallenge` (`codeLength` из ответа сервера, `attempts`, `expiresAtMs`, `nextSendAtMs`) → `complete({ challenge, code })` |
| Низкоуровнево | `client.user.accounts.initAdd` / `completeAdd` (отказы адреса уже с причинами домена `Account`) |

Отказы: домен `Account` — `AccountTaken` (адрес у другого пользователя; код не отправлен), `AccountLimitReached`
(сейчас 10), `AccountBlocked`; `AuthSession` / `UserNotRegistered` — у учётной записи вызывающего нет пользователя;
ошибки кода — общие (`CodeInvalid`, `CodeAttemptsExceeded`, `CodeExpired` в том числе `SESSION_NOT_FOUND`,
`CodeRequestLimitExceeded` — до 10 кодов в сутки, не чаще раза в 10 с). Effects: `SendCode`, `AddAccount`
(`NotApplied` — отказ кода или адреса; `Unknown` — проверьте `client.user.accounts.list`, повтор с тем же адресом
сервер принимает). Адрес, по которому вошли без регистрации, сервер привязывает и отзывает прежние входы по нему.

**Ключ интеграции — полные учётные данные владельца:** по нему можно без кода отвязать учётные записи пользователя
(кроме последней) и привязать свой адрес входа (код приходит на привязываемый адрес). Риск принят владельцем SDK и
сервером; храните ключ как пароль.

---

## 10. Мастера входа и удаления (хост без сессии)

Для хоста, у которого нет сессии между вызовами (MCP-сервер, агент): процесс идёт шагами, между ними хост хранит
только **состояние** — JSON. Состояние мастера входа — секрет (в нём токены; хост его запечатывает). Мастер удаления
учётных данных не держит: он работает на **клиенте хоста** (`{ client }`: ключ интеграции, `getAccessToken` или
`session.client`), хост пересоздаёт клиент и мастер на каждом вызове, а состояние секретов не содержит. **Шаг**
(`status` / `kind` / `detail`) — данные без секретов, его можно отдать агенту целиком. Мастера — оболочки над
`createLoginFlow`, `registerUser` и flow удаления на клиенте хоста (тот же, что у `session.createDeleteUserFlow()`): своей реализации
нет, причины ошибок те же (§2 «Ошибки кода подтверждения»).

| Мастер | Шаги | Итог |
|--------|------|------|
| `TorrowAuth.createLoginWizard` | `start({ account })` → `LoginCode` → `next({ code })`; новая учётная запись — `Registration` → `next({ registration })` (тот же `RegistrationDecision`, что у колбэка) | `Completed { registered }` → `openSession(state)` или `takeTokens(state)` (один из двух) |
| `TorrowAuth.createDeleteUserWizard({ client })` | `start()` → `DeleteCode` → `next({ code })` | `Completed { deletedCount }`; учётные данные пользователя сервер больше не принимает — хост закрывает сессию или забывает ключ |
| `TorrowAuth.createAddAccountWizard({ client })` | `start({ account })` → `AddAccountCode` (код на добавляемый адрес) → `next({ code })` | `Completed { accountType, accountName }`; отказ адреса — `Failed` `AccountTaken` / `AccountLimitReached` / `AccountBlocked` (другой адрес — новый `start`), `UserNotRegistered` |

- Шаг кода несёт `nextSendAtMs` — когда можно `{ resendCode: true }` (нет, если сервер срок не сообщил).
- Неверный код — тот же шаг с `lastError: CodeInvalid`, `attemptsLeft` и `error` (отказ сервера, `TorrowSdkErrorInfo`:
  та же форма, что у `Failed`); `{ resendCode: true }` — новый код.
- `Waiting` (лимит отправки кода, Mobile ID) — подождать `retryAfterSeconds`, затем `next(state)`. Лимит несёт
  `error`: есть `error.detail.retryAfterSeconds` — срок подсказал сервер, нет — выбрал SDK. Mobile ID несёт
  `expiresAtMs` — срок сессии подтверждения; истёк — `Failed` / `CodeExpired` без запроса.
- `error.serverError` — ответ сервера: при неверном коде в нём введённый код и идентификатор сессии кода.
  Что показывать пользователю и агенту, решает хост; ветвиться — по `lastError` и `reason`.
- `Failed` терминален: `CodeAttemptsExceeded`, `CodeExpired` (в том числе чужая или устаревшая сессия кода —
  `SESSION_NOT_FOUND`), `SessionExpired` (у удаления — 401 без тела: access истёк, ключ отозван), `LoginRejected`,
  `CaptchaFailed`, `RegistrationDeclined` (+ `declineCode`), `RegistrationFailed`, `NothingToDelete` (у учётной записи
  нет пользователя: сессия видит по access, клиент хоста — по 401 `INSUFFICIENT_AUTH_INFORMATION`),
  `DeletionPartial`. У мастера входа refresh из состояния при этом отозван.
- `cancel(state)` мастера входа — выход с отзывом refresh на любом шаге; у мастера удаления `cancel` нет — хост
  просто забывает состояние. Ошибка хоста (ввод не подходит шагу, чужое, испорченное или прежней версии состояние,
  нет клиента) — `TorrowSdkError` `InvalidInput` до HTTP.

**Удаление по ключу интеграции** (MCP): `TorrowAuth.createDeleteUserWizard({ client: new TorrowClient({ apiKey }) })`
→ `start()` → код на телефон или email пользователя → `next(state, { code })`. Ключи удалённого пользователя сервер
отзывает сам, не позже окна отзыва (60 с). Хост с токенами входа — клиент своей сессии
(`login.openSession(state)` / `TorrowAuth.fromTokens`). На шаге `Registration` мастера входа пользователя нет —
удалять нечего: хост отвечает `Decline`.

**Стыковка с мастером записи:** `BookingWizardStatus.AuthRequired` → `login.start({ account: step.detail.account })`
(учётная запись шага — та же форма `{ accountType, accountName }`, без преобразования; новая — шаг `Registration`) →
`login.openSession(state)` → `client.bookings` продолжает запись. Пример —
**`booking/via-wizard/register-on-booking-wizard.ts`**.

Примеры: **`examples/node/auth/wizard/`** (вход, регистрация и удаление, отказ).

---

## Два `Authorization` + гость

| Контекст | Кто | Где | Заголовок |
|----------|-----|-----|-----------|
| **`/api/v1/auth/*`** | Приложение | `appCredentials` в `TorrowAuth` / `TorrowClientConfig.appCredentials` | **Basic** |
| Остальной API | Пользователь | `getAccessToken` / `apiKey` / `session` → client с Bearer | **Bearer** |

Гостевой **`securityToken`**: **не** Bearer и **не** поле конфига клиента — только в **опциях конкретного вызова**. См. capability-map **«Гостевой доступ»** и **`examples/browser/guest-order/`**.

---

## Ключ разработчика

Вход и обновление токенов сервер принимает только с ключом приложения — парой `clientId` и `clientSecret`. В
`@torrow/sdk-auth` встроен общий ключ `DEFAULT_APP_CREDENTIALS`: он для знакомства с SDK, запуска примеров, разработки
и проверки. Число входов с ним может быть ограничено.

**До передачи продукта пользователям получите собственный ключ.** Он бесплатный и нужен любому продукту на SDK, даже
если тот работает без входа пользователя.

1. Напишите в техническую поддержку Torrow: [Telegram](https://t.me/TorrowSupport) или support@torrow.net.
2. Укажите в обращении:
   - организацию, а если вы физическое лицо — фамилию, имя и отчество;
   - ссылку на сайт;
   - контактное лицо: фамилию, имя, отчество и должность;
   - телефон и электронную почту для связи;
   - название и назначение продукта.
3. Не позднее одной недели придёт ключ или отказ.
4. Передайте ключ в `appCredentials` везде, где SDK его принимает. Клиенту без сессии — в
   `TorrowClientConfig.appCredentials`. В Node-примерах — переменные `TORROW_CLIENT_ID` и `TORROW_CLIENT_SECRET`, в
   browser-примере `spa-auth` — константа `appCredentials`.

Ключ можно включать в страницы, виджеты и мобильные приложения. Секрет из такого продукта увидит любой, поэтому ключ
обозначает продукт, а не защищает его и данные пользователей. Чтобы скрыть секрет, направьте запросы продукта через свой
сервер: пусть он заменяет заголовок `Authorization` в запросах `/api/v1/auth/*` на ваш ключ.

### Страница на своём домене (CORS)

Сервер Torrow принимает запросы браузера только со страниц сайтов Torrow. Пока ваш сайт не разрешён, странице нужен
прокси на своём домене: она обращается к `/api` своего сайта (`baseUrl: window.location.origin`), а прокси передаёт
запрос на `https://torrow.net`. Рецепт — [examples/browser/README.md](../../examples/browser/README.md#cors-и-прокси-на-своём-домене-b4).
Серверным приложениям и мобильным с нативными HTTP-запросами прокси не нужен.

---

## Построение подсистемы в приложении

1. Общие опции **`AuthOptions`**: обычно `{ tokenStorage }` (+ опционально `deviceInfo`, `appCredentials`, `userAgent`, `timeoutMs`, `refreshOnUnauthorized`, `splitTokens` в браузере); без `deviceInfo.deviceId` SDK сам генерирует и сохраняет id устройства.
2. **Storage:** Node/CLI → `FileTokenStorage` из **`@torrow/sdk-auth/node`**; тесты → `MemoryTokenStorage`; браузер/виджет → `LocalStorageTokenStorage` (главный вход `@torrow/sdk-auth`).
3. **UI владеет** `onCodeSent` / `getCode` / `onLink` / `session.onStatusChange` — пакет не рисует формы.
4. Старт: `connect` → при необходимости `loginWithOtp` / `loginWithLink`.
5. Domain-примеры репозитория: **`openExampleAuthSession`** = env+stdin/IMAP обвязка — **не** прод-шаблон (`examples/node/_shared/README.md`).

Короткий recipe (со встроенным ключом, см. «Ключ разработчика»; `phone` — плейсхолдер приложения):

```ts
import { TorrowAuth, TokenSessionStatus } from "@torrow/sdk-auth";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { AccountType, DeviceType, VerificationMethod } from "@torrow/sdk-client";

const phone = "+1..."; // E.164 or account as your app uses

const base = {
  tokenStorage: new FileTokenStorage("./.torrow-session.json"),
  deviceInfo: { deviceId: "my-device", deviceType: DeviceType.Desktop },
  // в продукте — собственный ключ разработчика: appCredentials: { clientId, clientSecret },
};

let { client, session } = await TorrowAuth.connect(base);
// Вход — только без токенов или с истёкшими; RegistrationRequired — вход уже есть, нужна регистрация (§7).
if (session.status === TokenSessionStatus.Unauthenticated || session.status === TokenSessionStatus.Expired) {
  ({ client, session } = await TorrowAuth.loginWithOtp({
    ...base,
    account: { accountType: AccountType.Phone, accountName: phone },
    supportedMethods: [
      VerificationMethod.TelegramGateway,
      VerificationMethod.MtsMobileId,
      VerificationMethod.Sms,
    ],
    onCodeSent: (challenge) => setLoginUi(challenge),
    getCode: (ctx) => waitForUserCodeSubmit(ctx),
  }));
}
```

Полные сниппеты 1–5: README [`@torrow/sdk-auth`](https://www.npmjs.com/package/@torrow/sdk-auth) §«Целевой клиентский код».

### Антипаттерн

**Не** оборачивать `client.raw` в «сначала `auth.refresh`, потом запрос» на том же транспорте с Bearer — риск циклов. Предпочитай **`@torrow/sdk-auth`** (`refreshOnUnauthorized` / ensure fresh) или безопасный **`client.auth.refresh`** (отдельный HTTP без user Bearer).

---

## Не путать

| Это | Не это |
|-----|--------|
| **`client.auth.sendCode`** — логин пользователя | **`client.contacts.sendCommunicationCode`** — канал контакта |
| **`TelegramGateway`** — OTP в Telegram | **`loginWithLink`** — deep-link, код не вводить |
| Гостевой **`securityToken`** | Bearer access / файл сессии |

Low-level демо (не канон входа): **`raw/send-code.ts`** — клиент `/api/v1/auth/*` без сессии (`new TorrowClient({ appCredentials })`).

---

## Частые ошибки API

| Ситуация | Что проверить |
|----------|---------------|
| **`AUTH_HEADER_MISSING`** / invalid request на auth | `appCredentials` (или дефолт SDK) / override `TORROW_CLIENT_ID` + `TORROW_CLIENT_SECRET` |
| **`INVALID_CLIENT`** (`ApiErrorName.InvalidClient`) при входе или refresh | Ключ приложения не принят: проверьте `clientId` и `clientSecret` в `appCredentials`. Повтор и новый вход не помогут; токены сессии остаются, и с верным ключом она продолжит работу |
| **`CODE_REQUEST_LIMIT_EXCEEDED`** | Пауза; новый `sendCode` / `loginWithOtp` |
| **`WRONG_SESSION_ACCESS_CODE`** / **`INCORRECT_ACCESS_CODE`** | `OtpErrorReason.CodeInvalid`: ввести код снова (§2 «Ошибки кода подтверждения») |
| **`TokenResp.status`** = `Pending` / `AwaitingSmsCode` | Не класть access в `getAccessToken` |
| **`TorrowSdkError с AuthSession / SessionNotReady`** | Deep-link ещё не подтверждён — продолжать `loginWithLink`, не одноразовый обмен кода |

---

## Примеры (роли)

| Роль | Файлы |
|------|--------|
| Канон | `auth-connect`, `functional/login`, `functional/login-mobile-id`, `functional/login-with-link`, `auth-logout`, `auth-from-tokens`, `auth-401-refresh-retry`, `auth-account-countries`, `object/register-user` (создаёт пользователя) |
| Канон API + демо-обвязка | `functional/login-email-imap`, `functional/login-captcha`, `auth-anonymous-public-service` |
| Advanced | `auth-refresh` |
| Канон, самодостаточные (создают и удаляют пользователя) | `functional/decline-registration`, `object/register-and-delete` |
| Очистка | `functional/delete-registered-user` (удаляет тестового пользователя после `object/register-user`) |
| Low-level | `raw/send-code` |

Env / запуск: **`examples/node/auth/README.md`**, **`examples/README.md`**.
