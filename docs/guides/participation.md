# Участие в элементе (participation) — флоу

Общий item-слой SDK (`client.notes.*`, `contacts`, `contexts`, `calendars`, `services`, `resources`, `cases`, … и Core у `loyaltySystems` / `loyaltyCards`): пути `…/participation/*`, `…/savetomindmap`, `…/sendlink`, `…/generatesecuritytoken`, `…/shorturl`.

Поведение — то же, что в приложении Torrow. Примеры: **`examples/node/participation/`** (сессии owner и peer).  
Карта намерений: **`docs/agents/capability-map.md`**. Сессии owner/peer (OTP / файл токенов): **`auth.md`**, **`examples/node/_shared/README.md`**.

**Не путать** `saveToMindMap` здесь (accept offer / open-link / securityToken) с **placement** User link в mind map — см. **`relations.md`**. Группы (setGroup / include / search members) — тоже **`relations.md`** + **`examples/node/groups/`**, не этот документ.

## Модель

Участник — персональная связь **профиль ↔ элемент**.

**Откуда брать `profileId` / `userProfileId` / `readerProfileId`:** `client.user.profiles.list` (или id из `client.user.profiles.create`). Профиль — контакт учётной записи (`MyProfile`), не поле `visitCard`. См. **`examples/node/profiles/README.md`**, карта — **`docs/agents/capability-map.md`** §«Профиль пользователя». Смена профиля на элементе — `updateParticipationProfile` на item-фасаде (e2e в `examples/node/participation/`, не в `profiles/`).

| Поле | Смысл |
|------|--------|
| **`participantType`** | Роль: `Owner` / `Manager` / `Editor` / `Publisher` / `Reader` / `PublicReader` |
| **`participantState`** | Статус связи (см. ниже) |

Список: **`listParticipants(itemId, { participantStateList, participantTypeList, … })`**. В UI группы «Waiting / Requesting / Rejected» — фильтры по state.

### `ParticipantState`

| State | Кто создал | Смысл |
|-------|------------|--------|
| **`Offered`** | владелец через **`share`** | приглашение отправлено; invitee ещё не принял |
| **`Requested`** | другой пользователь через **`requestAccess`** | ждёт решения владельца |
| **`Accepted`** | после accept / grant / save | участник в личном списке с правами |
| **`Rejected`** | invitee **`rejectOffer`** (или уход из Accepted через `reject`) | отказ от предложения |
| **`Declined`** | владелец **`declineAccess`** | отказ в запросе доступа |
| **`Revoked`** | владелец **`revokeOffer`** или requester **`revokeAccessRequest`** | приглашение/запрос отозваны |
| **`UnknownParticipantState`** | нет personal link | не участник |

### Announcements (уведомления в Torrow)

Сервер шлёт объявления (`client.announcements.list`); типы:

| Событие | Тип announcement | Кому |
|---------|------------------|------|
| `share` | `ShareItem` | invitee (кнопки Save / Hide) |
| `requestAccess` | `RequestAccessToItem` | владельцы (Allow / Deny) |
| `grantAccess` | `GrantAccessToItem` | requester |
| `declineAccess` | `DeclineAccessToItem` | requester |
| `revokeOffer` | `RevokeOfferToItem` | invitee |
| `revokeAccessRequest` | `RevokeRequestToItem` | владельцы |
| `rejectOffer` | `RejectOfferToItem` | владельцы |
| `saveToMindMap` (participate) | `SaveItemToMindMap` / `Participate` | владельцы (если настроено) |
| `sendLink` | `SendLinkOfItem` | получатели (**не** меняет participation) |

В UI «принять предложение» = **Save** → **`saveToMindMap`**, не отдельный `acceptOffer` API (такого метода нет).

---

## 1. Владелец делится (`share`) → участник принимает / отклоняет / владелец отзывает

```
(нет связи) --share--> Offered(+Reader|…)
Offered --saveToMindMap--> Accepted          // invitee «принять»
Offered --rejectOffer--> Rejected            // invitee «отклонить»
Offered --revokeOffer(owner)--> Revoked      // владелец «отозвать»
```

| Шаг | SDK | Кто |
|-----|-----|-----|
| Пригласить | `share(itemId, { userProfileId, readerProfileIdList, participantType, userMessage })` | владелец |
| Список / статус | `listParticipants(itemId, { participantStateList: ["Offered"] })` | владелец |
| Принять | `saveToMindMap(itemId, { userProfileId })` | invitee |
| Отклонить | `rejectOffer(itemId, profileId, { userMessage? })` | invitee |
| Отозвать | `revokeOffer(itemId, [profileId])` | владелец |

**Предусловие `share`:** профиль из `readerProfileIdList` уже должен быть в **личном списке владельца** (personal link). Иначе сервер кладёт ошибку в `failedToParticipate` (`CONTACT_IS_NOT_IN_PERSONAL_LIST`) — как UI «сначала добавь контакты». В примере: owner `contacts.saveToMindMap(peerProfileId)` → `notes.share`.

Если у цели уже был **`Requested`**, сервер при `share` может сразу **grant + participate** (как accept).

Пример: **`participation/notes-share.ts`**.

---

## 2. Другой пользователь запрашивает доступ (`requestAccess`)

```
(нет / Revoked / Rejected) --requestAccess--> Requested
Requested --grantAccess--> Accepted
Requested --declineAccess--> Declined
Requested --revokeAccessRequest(self)--> Revoked
```

| Шаг | SDK | Кто |
|-----|-----|-----|
| Запросить | `requestAccess(itemId, profileId, { userMessage? })` | не-владелец |
| Отозвать свой запрос | `revokeAccessRequest(itemId)` | requester |
| Дать доступ | `grantAccess(itemId, [profileId])` | владелец |
| Отказать | `declineAccess(itemId, [profileId], { userMessage? })` | владелец |

Владелец **не** может `requestAccess` к своему элементу: операции `RequestAccessToItem` в его `personalInfo.operationList` нет, сервер отказывает — `AccessDenied`.  
`grantAccess` без предшествующего `Requested` — не тот сценарий (не «share самому себе»).

Пример: **`participation/notes-access-flow.ts`**.

`requestAccess` не гарантирует `Requested` для всех исходных состояний: серверный `ChangeStateBL.RequestAccessToItemAsync` создаёт нового участника в Requested, но существующий Offered и некоторые ветки с AnyoneAccess.Read переходят в Accepted. Проверяйте возвращённый `participantState`; после Accepted заново читайте элемент. Критерии полноты содержимого и разрешённых действий: **[docs/guides/item-access-errors.md](item-access-errors.md)**.

---

## 3. Открытый / по ссылке элемент → сохранить в личный список

`PublicityType` — enum с членами `Personal`, `PublicWithRequest`, `PublicAvailable`, `Link`; на вход передаётся член enum (`PublicityType.Link`), строковый литерал не компилируется. Для нового корневого item значение задаётся через `options.publicityType` соответствующего create-метода; пропуск отправляет `Personal`, а одноимённое поле предметного body игнорируется. Create делает один исходный запрос без последующего setter/readback/retry. Для существующего item используется только `updatePublicity`; обычный update поле не принимает. `Private` временно исключён из-за серверного дефекта, `Undefined` исключён отдельным решением. При чтении SDK преобразует серверные `Private`/`Undefined` в `Personal`, включая вложенные item и ответы мутаций. Swagger, `components`/`paths` и исходные `*Dto` сохраняют wire-контракт; публичные модели SDK отражают нормализованный ответ. Текст заметок и произвольные пользовательские данные не меняются. Возврат `Private` требует отдельного изменения после подтверждённого исправления сервера; `Undefined` — отдельного решения.

Колонка **«Поиск»** — про общую текстовую выдачу **`client.search.contacts` / `notes` / `calendars` / `cases` / `resources` / `services`** (не про `list`). Индекс асинхронный. Новый item создавайте сразу с `options.publicityType: PublicityType.PublicAvailable` или `"PublicWithRequest"`; для уже существующего используйте **`updatePublicity`**. `notes.create` принимает значение только в options, `notes.update` его не меняет. Пример: **`examples/node/search/search-contacts.ts`**.

| Тип | Поиск (`client.search.*` текст) | Сохранить без одобрения владельца? |
|-----|----------------------------------|-------------------------------------|
| **`Personal`** | нет | нет — нужен Offered / securityToken / grant |
| **`Link`** | нет (доступ по ссылке/QR) | **да** (`saveToMindMap`) |
| **`PublicAvailable`** | да | **да** |
| **`PublicWithRequest`** | да | нет — сначала `requestAccess` → grant |

```
Link | PublicAvailable: (нет) --saveToMindMap--> Accepted(+Reader)
```

Владелец может получить announcement о новом участнике (`SaveItemToMindMap` / `Participate`), если включены уведомления.

---

## 4. Ссылки вне Torrow (не путать с `share`)

| Намерение | SDK | Participation? |
|-----------|-----|----------------|
| Короткая URL элемента | `getShortUrl(itemId)` → `string`; полный URL по коду — `client.search.resolveShortUrl(code)`; пример: **`participation/notes-short-url.ts`** | нет |
| In-app «вот ссылка» другому профилю | `sendLink(itemId, { profileId, recipientProfileIdList, message })`; пример: **`participation/notes-send-link.ts`** | **нет** (только `SendLinkOfItem`) |
| Внешняя ссылка с правами Reader (в приложении — «Получить ссылку») | `generateSecurityToken(itemId, { participantType: ParticipantType.Reader, participantState: ParticipantState.Accepted, roleIdList: […] })` → `token`; URL с `?securityToken=&askAboutAcceptElement=true` | при **`saveToMindMap({ securityToken })`**; пример: **`participation/notes-reader-link.ts`** |
| **Ссылка управления** (то же название в приложении) | тот же `generateSecurityToken`, но `participantType: ParticipantType.Owner` (+ `expiresAt` +7d, расширенный `roleIdList`) | при save с токеном — **`Accepted` + `Owner`**; пример: **`participation/notes-control-link.ts`** |

> **Invite-сессий (ссылка со сроком и лимитом активаций) на сервере нет:** `shareitemlink` и `activateshareitemsession` — заглушки (пустая строка / пустой ответ), поэтому у SDK их методов нет (путь доступен через `raw`). Ссылку на элемент дают `getShortUrl` и `generateSecurityToken` (Reader / Owner) + адрес элемента в вашем приложении; **не** собирать URL на клиенте из `getShortUrl` / item path. Invite в Torrow по тел/email — другой API (`inviteContact`).

Значения `roleIdList`: `Unauthenticated=0`, `Owner=2`, `Editor=3`, `Reader=4`, `PotentialReader=5`, `PublicReader=6`, `Manager=7`.

Так ссылки создаёт приложение Torrow:

```ts
// Обычная внешняя ссылка (Reader)
generateSecurityToken(id, {
  participantType: ParticipantType.Reader,
  participantState: ParticipantState.Accepted,
  roleIdList: [Reader, PublicReader, PotentialReader, Unauthenticated],
});
// URL: адрес элемента + ?securityToken=<token>&askAboutAcceptElement=true

// Ссылка управления — только для владельца элемента
generateSecurityToken(id, {
  expiresAt: /* +7 days */,
  participantType: ParticipantType.Owner,
  participantState: ParticipantState.Accepted,
  roleIdList: [Owner, Editor, Reader, PublicReader, PotentialReader, Manager, Unauthenticated],
});
// URL: адрес элемента + ?securityToken=<token>&askAboutAcceptElement=true
```

**Ссылка на заказ или событие.** Токен только на просмотр — роль не `Owner` и не `Manager`, `roleIdList` пуст или только
0, 4, 5, 6 (как у обычной ссылки) — не переносит заказ и не отменяет ни его, ни чужое участие: `AccessDenied` до
изменений. Чтобы разрешить действие, перечислите операцию в `operationTypeList`:

| Операция | Что разрешает получателю ссылки |
|----------|---------------------------------|
| `OperationType.UpdateOrderInfo` | Перенести заказ, даже если клиентов несколько; длительность и стоимость прежние |
| `OperationType.CaseCancel` | Отменить заказ целиком вместе с записями всех клиентов |
| `OperationType.CancelCaseParticipation` | Отменить любое участие, не только своё |

Сервер не сверяет получателя с участником, поэтому давайте только нужную операцию и срок `expiresAt`. Токен — секрет: не
логируйте его и не публикуйте ссылку с ним.

---

## 5. Гостевой токен заказа или события (не participation)

Гостевой `securityToken` выдаёт сервер при записи без входа, а не `generateSecurityToken`: на заказ —
`OrderResp.consumerSecurityToken` (`services.createOrder`, `bookings.create`), на событие —
`CheckInCaseParticipant.consumerSecurityToken` (`cases.caseParticipationCheckIn`; только при записи
без пользователя ровно одного потребителя). Участником элемента токен гостя не делает.

| Действие гостя без входа | SDK | Правило сервера |
|--------------------------|-----|-----------------|
| Записаться на событие | `cases.caseParticipationCheckIn` без Bearer | Только где организатор разрешил запись без входа, только по контактным данным: `registrarProfileId`, у участника `profileId`, `loyaltyCardId`, `subscriptionId`, `caseParticipantId`, тип не `Consumer` — `AccessDenied`. Окно регистрации: раньше `начало − registrationOpen` — `Conflict`, `http.apiErrorName` `ApiErrorName.CaseRegistrationNotStarted` (311276; `registrationOpen` 0 — открытие в момент начала); когда откроется и открыта ли сейчас — `orderActions(null, event)` (`registrationOpensAt`, `isRegistrationOpen`, `registrationClosesAt`) по прочитанному событию. Не хватает мест — `Conflict`, `ApiErrorName.MaxNumberOfConsumers` (311278) |
| Прочитать свою запись | `cases.get(caseId, { securityToken, caseParticipantId })`; заказ услуги с оплатой и действиями — `bookings.getOrder({ caseId, consumerSecurityToken, consumerCaseParticipantId })` | Чтение; ссылка гостю — `buildOrderOpenUrl` (страница заказа и события одна) |
| Отменить участие | `cases.cancelCaseParticipation(caseId, { consumerIdList: [caseParticipantId], securityToken })`; заказ мастера — `bookings.cancel` | **Значимое действие**: только с токеном, выданным на этот заказ или событие; токен другого заказа не помогает; иначе `AccessDenied`. Сроки отмены действуют (события: окно закрытия — 311277, тег Услуги события — 311319 только у события с Услугой) |
| Подтвердить участие | `cases.confirmCaseParticipantParticipation(caseId, caseParticipantId, { securityToken })` | Значимое действие — как отмена |
| Отменить заказ целиком, изменить время заказа | `cases.cancelCase(caseId, { securityToken })`, `services.updateOrderInfo` (токен в теле), `bookings.changeOrder` | Значимое действие — как отмена |

**Кто отменяет и переносит без токена (вошедший пользователь):**

- участие с профилем отменяет тот, кто владеет профилем или управляет им, а также владелец и менеджер заказа;
- участие без профиля (запись по контактным данным) — организатор (владелец, менеджер, держатель `UpdateOrder`,
  исполнитель), сам клиент и тот, кто его записал (после переноса — кто перенёс последним);
- заказ целиком отменяет организатор или клиент, если все неотменённые записи клиентов в нём свои; переносит организатор
  или единственный неотменённый клиент. Своя — запись на него самого, на профиль, которым он владеет или управляет, или
  сделанная им. Кто записал исполнителя, организатором не становится.

**Гость вошёл после записи.** Запись по контактным данным вошедшему обычно не принадлежит, поэтому токен нужен и дальше:
в `cases.cancelCase`, `cases.cancelCaseParticipation` и `services.updateOrderInfo` передавайте его и с Bearer, а методы
`bookings.*` вызывайте с той же сессией на клиенте без `getAccessToken` — с Bearer мастер токен не передаёт
([руководство мастера записи](booking-wizard.md#гостевой-доступ-к-заказу)).

Токен действует на весь заказ или событие, а не на одно участие: сервер примет с ним и `id` чужого участия. Поэтому
отправляй с ним только `id` участия самого гостя. Токен —
секрет гостя: не логировать, хранит хост. Без пользователя и без подходящего токена `personalInfo.operationList`
значимых операций не содержит. Подробно — `docs/agents/capability-map.md`, «Гостевой доступ». Пример записи гостя на событие
(окно регистрации и отказ до открытия, чтение и отмена по токену, отказ без токена) —
`examples/node/item-cases/event-guest-check-in.ts`.

---

## Двухпользовательские примеры

Полный цикл (share accept / requestAccess / open-save) нужен **второй аккаунт**:

| Env | Назначение |
|-----|------------|
| **`TORROW_TOKEN_FILE`** | сессия владельца (как обычно) |
| **`TORROW_PEER_AUTH_ACCOUNT_NAME`** + **`TYPE`** | OTP второго пользователя (`openPeerExampleAuthSession`) |
| **`TORROW_PEER_TOKEN_FILE`** | файл токенов peer (дефолт `examples/.torrow-peer-session.json`) |
| **`TORROW_SHARE_READER_PROFILE_ID`** | profileId peer без peer-сессии (только owner-side: share → Offered → revokeOffer) |

Без peer-профиля примеры **не** шарят на самого владельца и пишут, что пропустить.

Второй аккаунт без отдельного ящика — подадрес IMAP-ящика примеров (`local+sdkpeer@domain`): код читает IMAP, при
первом входе `openPeerExampleAuthSession` регистрирует пользователя сам. Подробно —
[`examples/README.md` «Тестирование через подадреса»](../../examples/README.md#тестирование-через-подадреса).
