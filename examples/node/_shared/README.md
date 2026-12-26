# Общие утилиты примеров (`_shared`)

Persist и OTP/deep-link оркестрация — в **`@torrow/sdk-auth`** (`TorrowAuth` / `TokenSession`; `FileTokenStorage` из `@torrow/sdk-auth/node`).  
`_shared` — **env-адаптер** + stdin/IMAP `getCode`: читает `TORROW_*`, печатает дружелюбные ошибки.

## Цепочка

```
session-otp-chain.ts           → openExampleAuthSession / openPeerExampleAuthSession
                                 ├─ TorrowAuth.connect (FileTokenStorage)
                                 └─ при необходимости TorrowAuth.loginWithOtp
                                    (IMAP getCode → иначе stdin getCode)
                                    peer: TORROW_PEER_AUTH_ACCOUNT_* + peer token file

session-otp-sendcode.ts        → readTorrowAuthAccountFromEnv / readPeerTorrowAuthAccountFromEnv / …
session-env.ts                 → readAppCredentialsFromEnv, readTokenFilePathFromEnv, readPeerTokenFilePathFromEnv
demo-service.ts                → DemoServiceSpec / createDemoService / deleteDemoService
demo-service-specs/*.ts        → *Spec + *BookingPlan (без profileId)
book-via-order-api.ts          → bookViaOrderApi + verify helpers для `booking/via-order-api/*.ts`
book-via-wizard.ts             → bookViaWizard (до post-create next) для `booking/via-wizard/*`
test-user.ts                   → временный тестовый пользователь (подадрес IMAP): регистрация, коды, удаление,
                                 isTestAccount, withCodeRequestBackoff
```

Domain-примеры получают сессию через **`openExampleAuthSession({ userAgent })`**.

## Ход выполнения patch-примеров

Patch-примеры выводят завершённые шаги напрямую через `console.log`, как `contexts-crud.ts`:
создание с ID временного элемента, чтение версии, изменения, no-op/ожидаемый конфликт и удаление.
Короткие результаты (`itemId`, `changed`, `version`, `noOp`, `deletedCount`) выводятся через `JSON.stringify`.
Полные DTO, настройки оплаты и токены не выводятся.

Запуск из корня репозитория, например:

```powershell
node --env-file=.env --import tsx examples/node/item-contexts/contexts-patch.ts
```

Последняя строка `… — OK` означает, что все показанные шаги и проверки пройдены,
включая подтверждённое удаление одного временного элемента. Код завершения — 0.
При отказе `console.error` выводит `… — FAILED` и диагностику, код завершения — 1.
ID успешно созданного элемента остаётся в предыдущих сообщениях.
При неизвестном исходе записи есть отдельное предупреждение: требуется самостоятельное чтение
перед решением о повторе или удалении. Автоматических retry/cleanup после ошибки нет.
FAILED означает остановку сценария, а не доказанное отсутствие изменений на сервере.
Ожидаемый конфликт версии в `services-patch.ts` считается пройденной проверкой.

Завершение patch-шага обычно подтверждается ответом сервера (ACK): `changed` сообщает о выполнении PUT,
но не заменяет независимый GET. В `services-patch-price.ts` отдельный шаг чтения проверяет очистку цены.
Итог OK относится к показанным проверкам, а не ко всем возможным свойствам элемента.

Вызовы SDK, сообщения и проверки явно находятся в `main`, без общего логгера.
Данные сценария заданы типизированными константами вне `main`;
тела, зависящие от ответа, собираются локально. Запросы, проверки версии, no-op, обработка ошибок и
очистка видны непосредственно в примере. Для прикладного решения выберите нужный профиль и целевой
элемент по правилам приложения: примеры берут первый доступный профиль и создают свой временный элемент.

В auth-примерах явно:

```ts
const appCredentials = readAppCredentialsFromEnv(); // env override или DEFAULT_APP_CREDENTIALS
const tokenStorage = new FileTokenStorage(readTokenFilePathFromEnv());
const deviceInfo = await readDeviceInfoFromEnv(tokenStorage);
const { client, session } = await TorrowAuth.connect({ appCredentials, tokenStorage, deviceInfo, userAgent });
```

Описание фасада и диаграммы: README **[`@torrow/sdk-auth`](https://www.npmjs.com/package/@torrow/sdk-auth)**. Подробно о входе и сессии: **[`docs/guides/auth.md`](../../../docs/guides/auth.md)**.

## Файл сессии

По умолчанию: **`examples/.torrow-session.json`** (в **`.gitignore`**). Переопределение — **`TORROW_TOKEN_FILE`**.

Для двухпользовательских сценариев участия (**`examples/node/participation/**`**):

| Env | Роль |
|-----|------|
| **`TORROW_PEER_AUTH_ACCOUNT_NAME`** + **`TORROW_PEER_AUTH_ACCOUNT_TYPE`** | OTP peer (`Phone` \| `Email`) — как owner, но отдельные ключи |
| **`TORROW_PEER_TOKEN_FILE`** | файл токенов peer; дефолт **`examples/.torrow-peer-session.json`** |
| **`openPeerExampleAuthSession`** | connect/refresh peer-файла → при необходимости `loginWithOtp` на peer-аккаунт (stdin, если email ≠ `TORROW_IMAP_USER`); peer-подадрес ящика при `RegistrationRequired` регистрируется сам — см. [«Тестирование через подадреса»](../../README.md#тестирование-через-подадреса) |

Флоу: **`docs/guides/participation.md`**.

В файле: access / refresh / срок access / **`deviceId`**.  
**`deviceType`** — из **`TORROW_AUTH_DEVICE_TYPE`** (или Desktop), в файл не пишется.

## Проверка env перед запуском

Корневой **`.env`** сам не подхватывается: см. **«Запуск с корневым `.env`»** в **`examples/README.md`**.

Нужно **хотя бы одно**:

1. В файле уже есть непросроченный access — OTP не нужен (`connect` → `authenticated`).
2. В файле есть refresh — сессия вызовет refresh (Basic: дефолт SDK или **`TORROW_CLIENT_ID`** + **`TORROW_CLIENT_SECRET`**).
3. Иначе OTP: IMAP при полном **`TORROW_IMAP_*`** + Email, иначе stdin. Telegram deep-link — **`functional/login-with-link.ts`**.
   **`TORROW_CLIENT_*`** для Basic не обязательны (дефолт SDK); задай их, чтобы перекрыть дефолт.
## Каноны примеров

| Путь | Роль | Когда |
|------|------|--------|
| **`auth-connect.ts`** | Канон | Restore / статус сессии. |
| **`functional/login.ts`** | Канон | OTP (phone/email; stdin = демо `getCode`). |
| **`functional/login-mobile-id.ts`** | Канон | Mobile ID + UI-сигналы. |
| **`functional/login-with-link.ts`** | Канон | Telegram deep-link. |
| **`auth-logout.ts`** | Канон | Выход / revoke. |
| **`functional/login-email-imap.ts`** | Канон API + демо IMAP | Email OTP; IMAP не для UI-приложений. |
| **`auth-from-tokens.ts`** | Канон API + демо | `fromTokens`; файл = stand-in хоста. |
| **`auth-401-refresh-retry.ts`** / **`auth-refresh.ts`** | Канон / advanced | 401-retry (default) / явный refresh. |
| **`auth-anonymous-public-service.ts`** | Канон API + демо CRUD | гостевой `new TorrowClient()` на публичный item. |
| **`raw/send-code.ts`** | Low-level демо | Не шаблон входа — см. `loginWithOtp`. |
| **`functional/login-captcha.ts`** | Канон API + демо captcha | Не копировать synthetic UUID. |
| Domain-примеры (`notes-create`, …) | Канон | **`openExampleAuthSession`**. |
| **`links-example.ts`** | Helpers | `examples/node/links/*`, `examples/node/groups/*` — временные заметки parent/child, membership в `links.list`, ACK записи, cleanup. |
| **`demo-service.ts`** + **`demo-service-specs/`** | Helpers | Materialize услуги из `DemoServiceSpec`; `deleteDemoService(client, created, { caseIds? })`. |
| **`book-via-order-api.ts`** | Helpers | `booking/via-order-api/*.ts` — plan → `createOrder` + verify helpers. |
| **`book-via-wizard.ts`** | Helpers | `booking/via-wizard/*` — plan → create → post-create `next`. |

## Сброс сессии

Удалить файл сессии или задать другой **`TORROW_TOKEN_FILE`**. Или **`auth-logout.ts`**.
