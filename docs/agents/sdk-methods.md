# Методы `TorrowClient`

<!-- Сгенерировано scripts/generate-sdk-method-table.mjs из sdkOperationCatalog (@torrow/sdk-docs). Не править вручную. -->

Метод → маршрут HTTP → назначение для каждого публичного метода фасадов. Назначение — первый абзац JSDoc метода
или русское наложение каталога операций. Маршрут указан у методов, которые делают ровно один запрос. Сценарии из
нескольких вызовов — в `capability-map.md` и `docs/guides/`; типы параметров и результатов — справочник API
(JSDoc в `index.d.ts`) и `sdkOperationCatalog`.

Фасадов: 44, методов: 713.

## Содержание

- [`client.accountingTransactions`](#clientaccountingtransactions)
- [`client.actionHistory`](#clientactionhistory)
- [`client.admin`](#clientadmin)
- [`client.announcements`](#clientannouncements)
- [`client.apiKeys`](#clientapikeys)
- [`client.auth`](#clientauth)
- [`client.bookings`](#clientbookings)
- [`client.calendars`](#clientcalendars)
- [`client.calendars.storage`](#clientcalendarsstorage)
- [`client.cases`](#clientcases)
- [`client.cases.storage`](#clientcasesstorage)
- [`client.contacts`](#clientcontacts)
- [`client.contacts.storage`](#clientcontactsstorage)
- [`client.contexts`](#clientcontexts)
- [`client.contexts.storage`](#clientcontextsstorage)
- [`client.exportImport`](#clientexportimport)
- [`client.externalConnections`](#clientexternalconnections)
- [`client.feedback`](#clientfeedback)
- [`client.groups`](#clientgroups)
- [`client.integrations`](#clientintegrations)
- [`client.links`](#clientlinks)
- [`client.loyalty.cards`](#clientloyaltycards)
- [`client.loyalty.cards.storage`](#clientloyaltycardsstorage)
- [`client.loyalty.systems`](#clientloyaltysystems)
- [`client.loyalty.systems.storage`](#clientloyaltysystemsstorage)
- [`client.notes`](#clientnotes)
- [`client.notes.storage`](#clientnotesstorage)
- [`client.raw`](#clientraw)
- [`client.reference.blockReasons`](#clientreferenceblockreasons)
- [`client.reference.thesaurus`](#clientreferencethesaurus)
- [`client.reports`](#clientreports)
- [`client.resources`](#clientresources)
- [`client.resources.storage`](#clientresourcesstorage)
- [`client.search`](#clientsearch)
- [`client.services`](#clientservices)
- [`client.services.storage`](#clientservicesstorage)
- [`client.user`](#clientuser)
- [`client.user.accounts`](#clientuseraccounts)
- [`client.user.calendars`](#clientusercalendars)
- [`client.user.devices`](#clientuserdevices)
- [`client.user.notifications`](#clientusernotifications)
- [`client.user.preferences`](#clientuserpreferences)
- [`client.user.profiles`](#clientuserprofiles)
- [`client.user.settings`](#clientusersettings)

## client.accountingTransactions

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `create` | `POST /api/v1/accountingtransactions` | Создаёт учётную транзакцию (начисление, списание, перевод) по карте лояльности или подписке. |
| `delete` | `DELETE /api/v1/accountingtransactions/{torrowId}` | Удаляет учётную транзакцию. |
| `getBalance` | `GET /api/v1/accountingtransactions/{torrowId}/balance` | Баланс объекта учёта (карты, подписки) по транзакциям; период — в `query`. |
| `listTransactions` | `GET /api/v1/accountingtransactions/{torrowId}/transactions` | Учётные транзакции объекта учёта; фильтры и страница — в `query`. |
| `update` | `PUT /api/v1/accountingtransactions/{transaction.id}` | Изменяет учётную транзакцию (id — в теле). |
| `updateState` | `PUT /api/v1/accountingtransactions/{torrowId}/state` | смена **`AccountingTransactionState`** (в query **`state`**). Названия продуктов — на языке запроса (`TorrowClientConfig.language`), иначе вариант `default` (docs/guides/request-language.md). |

## client.actionHistory

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `list` | `GET /api/v1/actionhistory` | Query: {@link ActionHistoryListQuery} — на шлюзе нужен непустой `language`; `itemIds` фильтрует по элементам (без него — лента пользователя). |

## client.admin

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `block` | `POST /api/v1/{domain}/{itemId}/block` | блокировка элемента. `reasonId` — id причины из `client.reference.blockReasons`, обязателен, как на сервере. Текст причины `options.reasonText` уходит под именем параметра домена (`reasonNote`, `reasonCalendar`, `reasonContext`, `reasonResource`, `reasonService`). |
| `unblock` | `POST /api/v1/{domain}/{itemId}/unblock` | снятие блокировки; домены — как у {@link block}. |

## client.announcements

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `list` | `GET /api/v1/announcements` | На шлюзе нужны **`language`** и **`state`/`stateList`** (иначе 500 или пустой список) — см. **`AnnouncementsListQuery`** / MCP **`AnnouncementsListQuery`**. |
| `updateState` | `POST /api/v1/announcements/updatestate` | Меняет состояние объявлений текущего пользователя (прочитано, скрыто). |

## client.apiKeys

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `create` | `POST /api/v1/apikeys` | Создаёт ключ API текущего пользователя; секрет ключа возвращается только в этом ответе. |
| `delete` | `DELETE /api/v1/apikeys/{keyId}` | Отзывает и удаляет ключ API. |
| `list` | `GET /api/v1/apikeys` | Ключи API текущего пользователя (без секретов). |

## client.auth

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `createSession` | `POST /api/v1/auth/session` | создание сессии аутентификации. |
| `refresh` | `POST /api/v1/auth/refresh` | новая пара токенов по refresh-токену. |
| `requestToken` | `POST /api/v1/auth/token` | обмен `sessionId` / `code` на `TokenResp` (смотри `status`). `body.splitTokens: false` — полные токены в JSON (Node, MCP, интеграционные ключи). `true` — сервер возвращает части токенов в JSON и HttpOnly cookies; приложение обеспечивает передачу cookies, SDK не восстанавливает токены из частей. Подробности и выбор режима — в README `@torrow/sdk-auth`, раздел «Когда использовать splitTokens». |
| `revoke` | `POST /api/v1/auth/revoke` | отзыв refresh-токена (`RevokeReq.token`). |
| `sendCode` | `POST /api/v1/auth/sendcode` | отправка кода входа; ответ `SendCodeResp` (`usedMethod`, `codeLength`, …). |

## client.bookings

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `cancel` | — | Отменить заказ, созданный по этой сессии. |
| `changeOrder` | — | Изменить созданный заказ — перенести, сменить ресурсы или то и другое: хост передаёт, что меняется ({@link BookingChangeOrderInput}), путь к серверу и проверки выбирает SDK. |
| `create` | — | Создать заказ после `ReadyToCreate`: решение хоста, `next` заказов не создаёт. |
| `estimatePrice` | — | Предварительная оценка цены по снимкам сессии. |
| `getOrder` | — | Прочитать созданный заказ и всё, что с ним можно сделать, одним вызовом — для хоста без сессии мастера («Мои записи», ссылка гостя `buildOrderOpenUrl`). |
| `listLoyaltyCards` | — | Карты лояльности для шага `Consumer`. |
| `listPaymentResources` | — | Способы оплаты услуги — кандидаты шага `Payment`. |
| `listResources` | — | Кандидаты группы ресурсов для шага `Resource` (`POST /services/{id}/resources`). |
| `listSlots` | — | Свободные слоты, на которые запись открыта, сгруппированные для показа ({@link BookingSlotsListQuery.layout}) в зоне сессии; слот не резервируется. |
| `next` | — | Следующий шаг: применяет ответ хоста на шаг одного вида (`choice.kind`) и сообщает, что нужно дальше ({@link BookingWizardStatus}). |
| `start` | — | Начать запись: новая сессия по услуге (`{ service }` или `{ serviceId }` — тогда услуга читается) и сразу первый шаг, как у `next`. |

## client.calendars

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `addTags` | — | Добавляет теги, которых ещё нет: `GET` → `PUT .../tags` с проверкой прочитанной версии; остальные теги не меняются. Все теги уже есть — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (`BehaviorSettingsTag`, путь `tags[i]`); их меняет `updateBehaviorSettings`. |
| `clearReminders` | — | Удаляет все личные напоминания текущего пользователя на элементе — `updateReminders(itemId, [])`. |
| `create` | `POST /api/v1/calendars` | Создаёт элемент домена из тела запроса и возвращает созданную карточку. |
| `declineAccess` | `PUT /api/v1/calendars/{torrowId}/participation/declineaccess` | владелец отклоняет запрос доступа. **`Requested`** → **`Declined`**. Body: `profileIds[]`; query **`userMessage`**. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `delete` | `DELETE /api/v1/calendars/{id}` | удаляет элемент. Без опций удаляется только сам элемент: `cascade` и `withPinnedItems` по умолчанию `false`; `profileId` и `securityToken` эндпоинт не принимает (`InvalidInput`). |
| `editReminders` | — | Правит личные напоминания текущего пользователя на элементе одним вызовом: чтение элемента → `edit(builder)` над `personalInfo.personalReminders` (`add`, `update(rid, patch)`, `remove(rid)`, `clear`) → проверка `validatePersonalReminders` → одна запись `updateReminders`. Без изменений запись не выполняется (`changed: false`). |
| `excludeCaseFromCustomCalendar` | `PUT /api/v1/calendars/{calendarId}/excludecasefromcustomcalendar` | Исключает события `caseIds` из пользовательского календаря `calendarId`. |
| `generateId` | — | Id элемента этого домена до `create` / загрузки файлов: клиентская генерация без запроса к API. |
| `generateSecurityToken` | `POST /api/v1/calendars/{torrowId}/generatesecuritytoken` | токен для внешней ссылки. **`participantType: Reader`** — обычная ссылка; **`Owner`** — ссылка управления. Получатель сохраняет через {@link saveToMindMap} с `securityToken` в теле. Сам по себе Offered не создаёт. |
| `generateSurveyId` | `GET /api/v1/idgenerator/Survey` | серверный Torrow ID опроса для `solutionData.surveyId` ({@link updateSolutionData}, {@link patchSolutionData}). Тип `Survey` клиент сгенерировать не может: кода типа нет в упаковке ID SDK. |
| `get` | `GET /api/v1/calendars/{id}` | карточка элемента. |
| `getByUniqueName` | `GET /api/v1/calendars/uniquename/{uniqueName}` | элемент по уникальному имени, в той же модели, что `get`. `profileId` принимают services и cases; у прочих доменов — `InvalidInput` (`UnsupportedOption`). |
| `getParticipantsAnonymousCount` | `GET /api/v1/calendars/{torrowId}/participants/anonymous` | Число анонимных участников элемента. |
| `getParticipantsNonAnonymousCount` | `GET /api/v1/calendars/{torrowId}/participants/nonanonymous` | Число участников элемента, видимых по профилю (не анонимных); фильтры — в `query`. |
| `getShortUrl` | `POST /api/v1/calendars/{torrowId}/shorturl` | короткая URL элемента (`string`), без смены participation. |
| `getTimetable` | — | Исходное расписание кейсов календаря — `PUT /api/v1/calendars/{id}/timetable`. После чтения нужных серверных страниц повторы явно разворачивает `expandRecurringTimetableCases`; права на исходные строки проверяет сервер. |
| `getTimetableStatistics` | `POST /api/v1/calendars/timetable/statistics` | Статистика расписания (число событий по периодам) для элементов и периода из тела запроса. |
| `grantAccess` | `PUT /api/v1/calendars/{torrowId}/participation/grantaccess` | владелец принимает запрос доступа. **`Requested`** → **`Accepted`**. Body: `profileIds[]`. Не путать с {@link share}. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). Лимит элементов тарифа у владельца — тоже там (`name: "MAX_NUMBER_OF_PERSONAL_LINKS"`): метод не отказывает. |
| `includeCase` | `PUT /api/v1/calendars/{calendarId}/includecase` | тело: массив id кейсов. |
| `list` | `GET /api/v1/calendars/personallist` | страница личного списка текущего пользователя: `items` (не больше `take`) и `hasMore` (на сервере есть строка с позиции `skip + take`). Следующая страница — `skip + take` своего запроса, пока `hasMore`. `take` — размер страницы, любое целое ≥ 0 (omit или `null` — 20); `skip` — смещение, целое ≥ 0 (omit или `null` — 0); прочие поля query уходят в каждом запросе без изменений. |
| `listGroups` | `GET /api/v1/calendars/{parentId}/group/list` | группы родителя, доступные для включения дочерних элементов; **не** члены группы (они — `client.search.*(…, { groupIds })`). Сортировка — `ItemViewSortCondition` (OpenAPI всех доменов полного фасада). |
| `listItemGroups` | `GET /api/v1/calendars/{itemId}/groups` | **`GroupStatus[]`**: в каких группах состоит `itemId` **в контексте родителя** `parentId`. |
| `listParticipants` | `GET /api/v1/calendars/{torrowId}/participants` | список участников. Фильтры: **`participantStateList`** (`Offered` / `Requested` / `Accepted` / …), **`participantTypeList`**. Query-тип: {@link TorrowItemCoreFacadeTParticipantsQuery}. Флоу: `docs/guides/participation.md`. |
| `listTags` | `GET /api/v1/calendars/{torrowId}/tags` | Теги элемента со счётчиками использования; фильтр и страница — в `query`. |
| `patch` | — | Частично изменяет календарь: полный GET и максимум один CAS PUT, без deep merge/readback/retry. |
| `patchSolutionData` | — | Полный GET карточки → no-op либо один CAS PUT выбранных настроек с сохранением корректных соседей. |
| `patchTags` | — | Добавляет и удаляет теги одной записью: `GET` → `PUT .../tags` с проверкой прочитанной версии. Итог — текущие теги без `remove`, затем отсутствующие теги из `add` в порядке входа; уже имеющиеся при добавлении и отсутствующие при удалении игнорируются. Итог совпал с прочитанным (в том числе пустая правка) — запись не выполняется (`changed: false`). |
| `prepareAndUploadFiles` | — | Готовит аватар элемента для `create` / `patch`: загружает новый файл и возвращает фрагмент `{ image? }`. Сам элемент не сохраняет. Набор — не больше одного файла, и он сам становится аватаром `image`: новый файл → `{ image: { id } }`; `[current.image]` → `{}`; пустой набор (`null` / `[]`) при `current.image` → `{ image: null }`, иначе `{}`. Формат файла не проверяется. `options.avatarTransform` (сжатие) получает новый файл до загрузки; загружается его результат. Иконка-пресет контекста: `{ body: buildContextIconSvgBytes(...), fileName: "{preset}.svg" }`. Проверки до HTTP (`InvalidInput`): `entries === undefined`, больше одного файла, прикреплённый файл без `current` или не равный `current.image`. Файл, загруженный перед неудачным create, остаётся непривязанным. |
| `prepareFileUploadUrls` | — | То же, что `prepareAndUploadFiles`, но байты загружает клиент: метод получает presigned URL и возвращает `{ uploads, fragment, expiresAt }`. Новый файл задаётся описанием без байтов (`FileUploadDescriptor`: `fileName`, `contentType?`, `fileSize?`, `clientKey?`). Правила набора те же: один файл, `[current.image]` → без изменений, пустой набор при `current.image` → `image: null`. |
| `reject` | `PUT /api/v1/calendars/{torrowId}/participation/reject` | body: **`profileId`**. |
| `rejectOffer` | `PUT /api/v1/calendars/{torrowId}/participation/rejectoffer` | invitee отклоняет приглашение. **`Offered`** → **`Rejected`**. Body: **`profileId`**. В UI часто только Hide announcement без этого вызова. |
| `removeFromPersonalList` | `DELETE /api/v1/calendars/personallist/{id}` | убирает элемент из личного списка текущего пользователя; сам элемент не удаляется. |
| `removeTags` | — | Удаляет перечисленные теги; отсутствующие игнорируются, остальные теги не меняются. `GET` → `PUT .../tags` с проверкой прочитанной версии; нечего удалять — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (путь `tags[i]`). |
| `requestAccess` | `PUT /api/v1/calendars/{torrowId}/participation/requestaccess` | запрос доступа (не-владелец). Body: **`profileId`**. Новый участник → **`Requested`**; некоторые существующие состояния → **`Accepted`**. Проверять возвращённый participantState; после Accepted заново прочитать элемент и проверить полноту содержимого. Владелец своего item вызвать не может. Дальше: {@link grantAccess} / {@link declineAccess} / {@link revokeAccessRequest}. |
| `revokeAccessRequest` | `PUT /api/v1/calendars/{torrowId}/participation/revokerequest` | requester отменяет свой запрос. **`Requested`** → **`Revoked`**. |
| `revokeOffer` | `PUT /api/v1/calendars/{torrowId}/participation/revokeoffer` | владелец отзывает приглашение. **`Offered`** → **`Revoked`**. Body: `profileIds[]`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `saveToMindMap` | `PUT /api/v1/calendars/{torrowId}/savetomindmap` | сохранить в личный список / mind map. Это же **accept** приглашения (`Offered` → `Accepted`); отдельного `acceptOffer` нет. Также: open/link save без одобрения; save по **`securityToken`** (Reader / Owner link). Флоу: `docs/guides/participation.md`. Тот же маршрут кладёт элемент в личную структуру (`parentItemId`, `offlinable`, `userProfileId`); размещение существующего элемента без участия — `client.links.attach` (см. `docs/guides/relations.md`). |
| `sendLink` | `PUT /api/v1/calendars/{itemId}/sendlink` | in-app «вот ссылка» другому профилю. Announcement **`SendLinkOfItem`**. **Не** создаёт `Offered` и не меняет participation (не путать с {@link share}). |
| `setGroup` | `PUT /api/v1/calendars/{torrowId}/group/set` | Делает элемент группой: роли, которые могут включать в неё элементы, читать, искать и менять её элементы и подписчиков (`SetGroupItemReq`). |
| `share` | `PUT /api/v1/calendars/{torrowId}/participation/share` | владелец приглашает профили. Создаёт **`Offered`** (+ тип из body); invitee — announcement **`ShareItem`**. Принять = {@link saveToMindMap} (отдельного `acceptOffer` нет). Отозвать = {@link revokeOffer}. Флоу: `docs/guides/participation.md`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `unsetGroup` | `PUT /api/v1/calendars/{torrowId}/group/unset` | Снимает с элемента роль группы. |
| `update` | `PUT /api/v1/calendars/{body.id}` | `options.versionToCheck` включает проверку версии на сервере, `securityToken` — гостевой доступ. |
| `updateAccounts` | `PUT /api/v1/calendars/{torrowId}/updateaccounts` | Привязывает к элементу и отвязывает от него учётные записи (`accountId`, `include`); ответ — что включено и исключено. |
| `updateAlias` | `PUT /api/v1/calendars/{itemId}/alias` | Задаёт личный псевдоним элемента текущего пользователя (`null` снимает). |
| `updateFeedbackOptions` | `PUT /api/v1/calendars/{torrowId}/feedbacks/options` | Задаёт вид отзывов элемента (`feedbackType`): какие оценки и сообщения отзывов принимаются. |
| `updateIntegrations` | `PUT /api/v1/calendars/{torrowId}/integrations` | Заменяет список интеграций элемента (`integrationIds` — id из `client.integrations`). |
| `updateLastUsageTime` | `PUT /api/v1/calendars/{itemId}/lastusagetime` | тело ISO date-time string. |
| `updateMasterInfo` | `PUT /api/v1/calendars/{torrowId}/masterinfo` | Задаёт мастер-элемент элемента и его версию (`masterItemId`, `masterItemVersion`). |
| `updateNotificationWayList` | `PUT /api/v1/calendars/{itemId}/notificationwaylist` | Заменяет способы доставки уведомлений текущего пользователя по элементу. |
| `updateOfflinable` | `PUT /api/v1/calendars/{itemId}/offlinable` | Включает или выключает доступность элемента офлайн для текущего пользователя. |
| `updateParticipationProfile` | `PUT /api/v1/calendars/{itemId}/participation/profile` | Меняет профиль, от имени которого текущий пользователь участвует в элементе. |
| `updateParticipationType` | `PUT /api/v1/calendars/{torrowId}/participation/{participantProfileId}/type` | Меняет тип участия (роль) участника `participantProfileId` в элементе: Owner, Manager, Participant, … |
| `updatePersonalListOrder` | `POST /api/v1/calendars/personallist/updateorder` | Меняет порядок элементов в личном списке текущего пользователя. |
| `updatePersonalSolutionData` | `PUT /api/v1/calendars/{itemId}/personalsolutiondata` | Заменяет личные настройки элемента текущего пользователя (например, `favoriteOrder`). |
| `updatePublicity` | `PUT /api/v1/calendars/{torrowId}/publicity` | только Personal, PublicWithRequest, PublicAvailable или Link. |
| `updateReminders` | `PUT /api/v1/calendars/{itemId}/reminders` | заменяет весь список личных напоминаний текущего пользователя на элементе; `[]` очищает. Ответ — `ObjectInfo` личной связи пользователя с элементом, не самого элемента. |
| `updateSolutionData` | — | Полная запись настроек карточки без внутреннего чтения; имена типов переводятся в wire-коды. |
| `updateTags` | `PUT /api/v1/calendars/{torrowId}/tags` | заменяет весь список тегов; `[]` очищает. |
| `updateTorrowAccountId` | `PUT /api/v1/calendars/{torrowId}/torrowaccount/id` | тело: JSON-string account id. |
| `updateUniqueName` | `PUT /api/v1/calendars/{itemId}/uniquename` | Задаёт уникальное имя элемента — короткий публичный адрес (`getByUniqueName` читает по нему). |

## client.calendars.storage

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `generateFileId` | — | Id нового файла (тип **File**) в шарде владельца, без запроса к API. Загружайте файл в puturl того элемента, к которому он будет прикреплён, и передавайте его id как `ownerTorrowId`. |
| `getImageInfo` | — | Полная карточка без аватара → null (1 GET); иначе FileInfo из image/info (2 GET). Требуется доступ к Full. |
| `getImagePutUrl` | `GET /api/v1/calendars/{itemId}/image/puturl` | presigned URL для загрузки аватара. |
| `uploadImage` | — | Загружает файл аватара: `image/puturl` + PUT байтов. Возвращает ссылку `{ id }` для `image` в create/patch. Сам элемент не меняется. Файл загружается в puturl элемента `itemId` (он может ещё не существовать — так загружают файл до create); прикрепить его можно только к этому элементу. Файл, не попавший в элемент (например, после неудачного create), остаётся непривязанным: SDK и сервер его не удаляют. Основной путь установки аватара — `prepareAndUploadFiles` фасада. Права на загрузку — как у {@link getImagePutUrl}: изменение существующего элемента или вход для ещё не созданного; без `Authorization` — `AuthenticationRequired`. |

## client.cases

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `acceptCase` | `POST /api/v1/cases/{torrowId}/accept` | Исполнитель принимает событие (заказ) в работу; `userMessage` — сообщение участникам. |
| `addTags` | — | Добавляет теги, которых ещё нет: `GET` → `PUT .../tags` с проверкой прочитанной версии; остальные теги не меняются. Все теги уже есть — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (`BehaviorSettingsTag`, путь `tags[i]`); их меняет `updateBehaviorSettings`. |
| `applyJsonPatch` | `POST /api/v1/cases/{torrowId}/patch` | Личные напоминания не восстанавливает: JSON Patch не меняет начало, вживую путь не проверен (400 на замене поля). Сервер по коду удаляет прошедшие напоминания и напоминания раньше начала и здесь — при необходимости восстановите их `shiftPersonalReminders` + `updateReminders`. |
| `approveCaseParticipation` | `PUT /api/v1/cases/{torrowId}/caseparticipation/approvecaseparticipation` | Одобряет заявки участников события (`body` — участники и сообщение). |
| `bookResources` | — | Бронирование ресурсов участниками события — `PUT /api/v1/cases/{torrowId}/caseparticipation/bookresources` (`BookResourcesReq`: регистратор, потребители со своими ресурсами, сообщение, версия). Заменяет устаревшие операции сервера `bookresourcesforme` / `bookresourcesforother`. |
| `cancelCase` | — | Отменяет событие целиком вместе с участием всех участников (`POST /api/v1/cases/{torrowId}/cancel`). |
| `cancelCaseParticipation` | `PUT /api/v1/cases/{torrowId}/caseparticipation/cancelcaseparticipation` | отмена участия. Сроки отмены (`registrationClose`, тег услуги `<минуты>:DisableCancelMyParticipation`) сервер проверяет всем, кроме владельца и менеджера заказа, включая гостя с токеном (`securityToken` в теле), до любых изменений: поздняя отмена — HTTP 409 `CASE_REGISTRATION_HAS_ALREADY_FINISHED` (311277, окно закрытия) или `CASE_CANCELLATION_DEADLINE_PASSED` (311319, тег; имя тега без учёта регистра), участие не меняется. Показать отмену заранее — `orderActions(...).cancelScope`; `bookings.cancel` отдаёт этот отказ причиной `CancelNotAllowed`. |
| `caseParticipationCheckIn` | `PUT /api/v1/cases/{torrowId}/caseparticipation/checkin` | записывает участников события. Ошибка оплаты — `TorrowSdkError` домена `PaymentProvider`. Отказ создания платежа приходит после сохранения участия (effects `CheckIn: Applied`, `CreatePayment: NotApplied`); `PaymentResourceRequired` — до него. |
| `clearReminders` | — | Удаляет все личные напоминания текущего пользователя на элементе — `updateReminders(itemId, [])`. |
| `completeCase` | `POST /api/v1/cases/{torrowId}/complete` | Завершает событие (заказ): работа выполнена. |
| `confirmCaseParticipantParticipation` | `PATCH /api/v1/cases/{torrowId}/caseparticipants/{caseParticipantId}/confirmparticipation` | Подтверждает фактическое участие участника события (пришёл на запись). |
| `confirmPayment` | — | Подтвердить получение оплаты билета потребителя — например, наличных за заказ с `PaymentProviderType.Cash`. Вызывает владелец услуги / регистратор от профиля `input.profileId`; `input.ticket` — результат {@link CasesFacade.getConsumerTicket}. `PUT /api/v1/cases/{caseId}/caseparticipants/approvemoneyreceive`, затем повторное чтение билета. |
| `create` | — | Создаёт событие. Эндпоинт выбирает фасад: `POST /api/v1/cases` (тело `CaseItem`, участие создателя — в query) либо, если заданы непустые `checkIn.reminders` или `checkIn.roadTimeAfter`, — `PUT /api/v1/cases` с оболочкой `CreateCaseReq` (только она принимает напоминания и дорогу после события; сервер помечает её как устаревающую). |
| `declineAccess` | `PUT /api/v1/cases/{torrowId}/participation/declineaccess` | владелец отклоняет запрос доступа. **`Requested`** → **`Declined`**. Body: `profileIds[]`; query **`userMessage`**. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `declineWork` | `POST /api/v1/cases/{torrowId}/declinework` | Исполнитель отказывается от работы по событию (заказу); `userMessage` — сообщение участникам. |
| `delete` | `DELETE /api/v1/cases/{id}` | удаляет элемент. Без опций удаляется только сам элемент: `cascade` и `withPinnedItems` по умолчанию `false`; `profileId` и `securityToken` эндпоинт не принимает (`InvalidInput`). |
| `editCaseActions` | — | Правит действия заказа (`caseActionList`) одним вызовом: правки `edits` применяются по порядку к действующему списку заказа (тот же вид, что у `get`) и записываются максимум одним CAS PUT заказа, без retry и readback. |
| `editReminders` | — | Правит личные напоминания текущего пользователя на элементе одним вызовом: чтение элемента → `edit(builder)` над `personalInfo.personalReminders` (`add`, `update(rid, patch)`, `remove(rid)`, `clear`) → проверка `validatePersonalReminders` → одна запись `updateReminders`. Без изменений запись не выполняется (`changed: false`). |
| `generateId` | — | Id элемента этого домена до `create` / загрузки файлов: клиентская генерация без запроса к API. |
| `generateSecurityToken` | `POST /api/v1/cases/{torrowId}/generatesecuritytoken` | токен для внешней ссылки. **`participantType: Reader`** — обычная ссылка; **`Owner`** — ссылка управления. Получатель сохраняет через {@link saveToMindMap} с `securityToken` в теле. Сам по себе Offered не создаёт. |
| `generateSurveyId` | `GET /api/v1/idgenerator/Survey` | серверный Torrow ID опроса для `solutionData.surveyId` ({@link updateSolutionData}, {@link patchSolutionData}). Тип `Survey` клиент сгенерировать не может: кода типа нет в упаковке ID SDK. |
| `get` | `GET /api/v1/cases/{id}` | карточка элемента. |
| `getByUniqueName` | `GET /api/v1/cases/uniquename/{uniqueName}` | элемент по уникальному имени, в той же модели, что `get`. `profileId` принимают services и cases; у прочих доменов — `InvalidInput` (`UnsupportedOption`). |
| `getCaseParticipant` | `GET /api/v1/cases/{torrowId}/caseparticipants/{caseParticipantId}` | участник с билетом и способом оплаты. Гость читает так своё участие с `securityToken` (id участника — `session.consumerCaseParticipantId` после `bookings.create`); без токена сервер гостю отказывает. |
| `getCaseParticipantsCount` | `GET /api/v1/cases/{torrowId}/caseparticipants/count` | Число участников события; фильтры — в `query`. |
| `getConsumerTicket` | — | Билет заказа и ссылка оплаты для **владельца услуги / регистратора** (вызов от их сессии). Их `get` не содержит `personalInfo.ticketResource` — сервер строит `personalInfo` из участия читающего, а билет принадлежит потребителю. Источник — участник `Consumer` из `listCaseParticipants`. Покупатель своей сессией читает билет через `get` + `getTicketPaymentUrl`. Гость с `securityToken` билета в `get` не видит и список участников не получает — свой билет он читает `getCaseParticipant` по id своего участника или `bookings.getOrder` с `consumerCaseParticipantId`. Ссылка — значение поля билета, без учёта состояния заказа: предлагать ли оплату, решает `pendingPayment` детали `bookings.getOrder`. |
| `getEffectiveCaseActions` | — | Действия, которые сервер реально применяет к заказу. Заказ не копирует действия услуги, а наследует их, пока его `caseActionList` пуст или `null`; непустой список заказа полностью заменяет список услуги. Читает заказ (`GET /api/v1/cases/{caseId}`), а при пустом списке — его услугу (`GET /api/v1/services/{serviceId}`). Только чтение. Вернуть заказ к действиям услуги — `patch(caseId, { caseActionList: null })`. |
| `getParticipantsAnonymousCount` | `GET /api/v1/cases/{torrowId}/participants/anonymous` | Число анонимных участников элемента. |
| `getParticipantsNonAnonymousCount` | `GET /api/v1/cases/{torrowId}/participants/nonanonymous` | Число участников элемента, видимых по профилю (не анонимных); фильтры — в `query`. |
| `getShortUrl` | `POST /api/v1/cases/{torrowId}/shorturl` | короткая URL элемента (`string`), без смены participation. |
| `grantAccess` | `PUT /api/v1/cases/{torrowId}/participation/grantaccess` | владелец принимает запрос доступа. **`Requested`** → **`Accepted`**. Body: `profileIds[]`. Не путать с {@link share}. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). Лимит элементов тарифа у владельца — тоже там (`name: "MAX_NUMBER_OF_PERSONAL_LINKS"`): метод не отказывает. |
| `list` | `GET /api/v1/cases/personallist` | страница личного списка текущего пользователя: `items` (не больше `take`) и `hasMore` (на сервере есть строка с позиции `skip + take`). Следующая страница — `skip + take` своего запроса, пока `hasMore`. `take` — размер страницы, любое целое ≥ 0 (omit или `null` — 20); `skip` — смещение, целое ≥ 0 (omit или `null` — 0); прочие поля query уходят в каждом запросе без изменений. |
| `listCaseParticipants` | `GET /api/v1/cases/{torrowId}/caseparticipants` | У участника-потребителя заказа — его билет (`ticketResource`) и способ оплаты (`paymentResource`); секреты провайдера сервер обнуляет. |
| `listGroups` | `GET /api/v1/cases/{parentId}/group/list` | группы родителя, доступные для включения дочерних элементов; **не** члены группы (они — `client.search.*(…, { groupIds })`). Сортировка — `ItemViewSortCondition` (OpenAPI всех доменов полного фасада). |
| `listItemGroups` | `GET /api/v1/cases/{itemId}/groups` | **`GroupStatus[]`**: в каких группах состоит `itemId` **в контексте родителя** `parentId`. |
| `listParticipants` | `GET /api/v1/cases/{torrowId}/participants` | список участников. Фильтры: **`participantStateList`** (`Offered` / `Requested` / `Accepted` / …), **`participantTypeList`**. Query-тип: {@link TorrowItemCoreFacadeTParticipantsQuery}. Флоу: `docs/guides/participation.md`. |
| `listResources` | `GET /api/v1/cases/{torrowId}/resources` | Ресурсы, забронированные событием (заказом). |
| `listTags` | `GET /api/v1/cases/{torrowId}/tags` | Теги элемента со счётчиками использования; фильтр и страница — в `query`. |
| `patch` | — | Частично изменяет конфигурацию события через полный GET и максимум один CAS PUT, без retry/readback; существующий applyJsonPatch остаётся отдельным POST /{id}/patch. Переданный `caseActionList` до GET проверяет `validateCaseActions` (проблемы — отклонённый промис `InvalidInput` с `CaseActionListErrorDetail`); `null` валиден и возвращает заказ к действиям услуги. |
| `patchSolutionData` | — | Полный GET карточки → no-op либо один CAS PUT выбранных настроек с сохранением корректных соседей. |
| `patchTags` | — | Добавляет и удаляет теги одной записью: `GET` → `PUT .../tags` с проверкой прочитанной версии. Итог — текущие теги без `remove`, затем отсутствующие теги из `add` в порядке входа; уже имеющиеся при добавлении и отсутствующие при удалении игнорируются. Итог совпал с прочитанным (в том числе пустая правка) — запись не выполняется (`changed: false`). |
| `planCase` | `POST /api/v1/cases/{torrowId}/plan` | Ошибка оплаты повторного чекина отменённых участников — `TorrowSdkError` домена `PaymentProvider`; смена состояния к этому моменту уже сохранена (effects `ChangeCaseState: Applied`). Участие после такого отказа остаётся без платежа — что делать, field-docs шага `PaymentProviderEffectStep.CheckIn`. Отказ `ApiErrorName.ConsumerCaseTooClose` (`Conflict`) тоже приходит после смены состояния, но без effects: участие осталось отменённым, перечитайте заказ. |
| `prepareAndUploadFiles` | — | Готовит аватар элемента для `create` / `patch`: загружает новый файл и возвращает фрагмент `{ image? }`. Сам элемент не сохраняет. Набор — не больше одного файла, и он сам становится аватаром `image`: новый файл → `{ image: { id } }`; `[current.image]` → `{}`; пустой набор (`null` / `[]`) при `current.image` → `{ image: null }`, иначе `{}`. Формат файла не проверяется. `options.avatarTransform` (сжатие) получает новый файл до загрузки; загружается его результат. Иконка-пресет контекста: `{ body: buildContextIconSvgBytes(...), fileName: "{preset}.svg" }`. Проверки до HTTP (`InvalidInput`): `entries === undefined`, больше одного файла, прикреплённый файл без `current` или не равный `current.image`. Файл, загруженный перед неудачным create, остаётся непривязанным. |
| `prepareFileUploadUrls` | — | То же, что `prepareAndUploadFiles`, но байты загружает клиент: метод получает presigned URL и возвращает `{ uploads, fragment, expiresAt }`. Новый файл задаётся описанием без байтов (`FileUploadDescriptor`: `fileName`, `contentType?`, `fileSize?`, `clientKey?`). Правила набора те же: один файл, `[current.image]` → без изменений, пустой набор при `current.image` → `image: null`. |
| `reject` | `PUT /api/v1/cases/{torrowId}/participation/reject` | body: **`profileId`**. |
| `rejectCase` | `POST /api/v1/cases/{torrowId}/reject` | Отклоняет событие (заказ) — исполнитель или владелец не принимает его. |
| `rejectOffer` | `PUT /api/v1/cases/{torrowId}/participation/rejectoffer` | invitee отклоняет приглашение. **`Offered`** → **`Rejected`**. Body: **`profileId`**. В UI часто только Hide announcement без этого вызова. |
| `removeFromPersonalList` | `DELETE /api/v1/cases/personallist/{id}` | убирает элемент из личного списка текущего пользователя; сам элемент не удаляется. |
| `removeTags` | — | Удаляет перечисленные теги; отсутствующие игнорируются, остальные теги не меняются. `GET` → `PUT .../tags` с проверкой прочитанной версии; нечего удалять — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (путь `tags[i]`). |
| `requestAccess` | `PUT /api/v1/cases/{torrowId}/participation/requestaccess` | запрос доступа (не-владелец). Body: **`profileId`**. Новый участник → **`Requested`**; некоторые существующие состояния → **`Accepted`**. Проверять возвращённый participantState; после Accepted заново прочитать элемент и проверить полноту содержимого. Владелец своего item вызвать не может. Дальше: {@link grantAccess} / {@link declineAccess} / {@link revokeAccessRequest}. |
| `returnToVerification` | `POST /api/v1/cases/{torrowId}/returntoverification` | Ошибка оплаты повторного чекина отменённых участников — `TorrowSdkError` домена `PaymentProvider`; смена состояния к этому моменту уже сохранена (effects `ChangeCaseState: Applied`). Участие после такого отказа остаётся без платежа — что делать, field-docs шага `PaymentProviderEffectStep.CheckIn`. Отказ `ApiErrorName.ConsumerCaseTooClose` (`Conflict`) тоже приходит после смены состояния, но без effects: участие осталось отменённым, перечитайте заказ. |
| `revokeAccessRequest` | `PUT /api/v1/cases/{torrowId}/participation/revokerequest` | requester отменяет свой запрос. **`Requested`** → **`Revoked`**. |
| `revokeOffer` | `PUT /api/v1/cases/{torrowId}/participation/revokeoffer` | владелец отзывает приглашение. **`Offered`** → **`Revoked`**. Body: `profileIds[]`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `revokePaymentConfirmation` | — | Снять подтверждение оплаты (оформить возврат): билет снова ждёт оплаты. `PUT /api/v1/cases/{caseId}/caseparticipants/rejectmoneyreceive`, затем повторное чтение билета. Параметры и ошибки — как у {@link CasesFacade.confirmPayment}. |
| `saveToMindMap` | `PUT /api/v1/cases/{torrowId}/savetomindmap` | сохранить в личный список / mind map. Это же **accept** приглашения (`Offered` → `Accepted`); отдельного `acceptOffer` нет. Также: open/link save без одобрения; save по **`securityToken`** (Reader / Owner link). Флоу: `docs/guides/participation.md`. Тот же маршрут кладёт элемент в личную структуру (`parentItemId`, `offlinable`, `userProfileId`); размещение существующего элемента без участия — `client.links.attach` (см. `docs/guides/relations.md`). |
| `sendLink` | `PUT /api/v1/cases/{itemId}/sendlink` | in-app «вот ссылка» другому профилю. Announcement **`SendLinkOfItem`**. **Не** создаёт `Offered` и не меняет participation (не путать с {@link share}). |
| `setGroup` | `PUT /api/v1/cases/{torrowId}/group/set` | Делает элемент группой: роли, которые могут включать в неё элементы, читать, искать и менять её элементы и подписчиков (`SetGroupItemReq`). |
| `share` | `PUT /api/v1/cases/{torrowId}/participation/share` | владелец приглашает профили. Создаёт **`Offered`** (+ тип из body); invitee — announcement **`ShareItem`**. Принять = {@link saveToMindMap} (отдельного `acceptOffer` нет). Отозвать = {@link revokeOffer}. Флоу: `docs/guides/participation.md`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `takeInWork` | `POST /api/v1/cases/{torrowId}/takeinwork` | Ошибка оплаты повторного чекина отменённых участников — `TorrowSdkError` домена `PaymentProvider`; смена состояния к этому моменту уже сохранена (effects `ChangeCaseState: Applied`). Участие после такого отказа остаётся без платежа — что делать, field-docs шага `PaymentProviderEffectStep.CheckIn`. Отказ `ApiErrorName.ConsumerCaseTooClose` (`Conflict`) тоже приходит после смены состояния, но без effects: участие осталось отменённым, перечитайте заказ. |
| `unsetGroup` | `PUT /api/v1/cases/{torrowId}/group/unset` | Снимает с элемента роль группы. |
| `update` | `PUT /api/v1/cases/{body.id}` | `caseActionList` проверяется только в новых действиях без `rid`: сохранённые (с `rid`) передаются как есть, чтобы правка заказа со старыми или нестандартными действиями не отклонялась; дубль `rid` (`DuplicateRid`) отклоняется всегда. Полный список проверяют `create` и `patch`. |
| `updateAccounts` | `PUT /api/v1/cases/{torrowId}/updateaccounts` | Привязывает к элементу и отвязывает от него учётные записи (`accountId`, `include`); ответ — что включено и исключено. |
| `updateAlias` | `PUT /api/v1/cases/{itemId}/alias` | Задаёт личный псевдоним элемента текущего пользователя (`null` снимает). |
| `updateCaseParticipantFields` | `PATCH /api/v1/cases/{torrowId}/caseparticipants/{caseParticipantId}/fields` | Меняет поля участника события (данные потребителя, требуемые услугой). |
| `updateFeedbackOptions` | `PUT /api/v1/cases/{torrowId}/feedbacks/options` | Задаёт вид отзывов элемента (`feedbackType`): какие оценки и сообщения отзывов принимаются. |
| `updateIntegrations` | `PUT /api/v1/cases/{torrowId}/integrations` | Заменяет список интеграций элемента (`integrationIds` — id из `client.integrations`). |
| `updateLastUsageTime` | `PUT /api/v1/cases/{itemId}/lastusagetime` | тело ISO date-time string. |
| `updateMasterInfo` | `PUT /api/v1/cases/{torrowId}/masterinfo` | Задаёт мастер-элемент элемента и его версию (`masterItemId`, `masterItemVersion`). |
| `updateNotificationWayList` | `PUT /api/v1/cases/{itemId}/notificationwaylist` | Заменяет способы доставки уведомлений текущего пользователя по элементу. |
| `updateOfflinable` | `PUT /api/v1/cases/{itemId}/offlinable` | Включает или выключает доступность элемента офлайн для текущего пользователя. |
| `updateParticipationProfile` | `PUT /api/v1/cases/{itemId}/participation/profile` | Меняет профиль, от имени которого текущий пользователь участвует в элементе. |
| `updateParticipationType` | `PUT /api/v1/cases/{torrowId}/participation/{participantProfileId}/type` | Меняет тип участия (роль) участника `participantProfileId` в элементе: Owner, Manager, Participant, … |
| `updatePersonalListOrder` | `POST /api/v1/cases/personallist/updateorder` | Меняет порядок элементов в личном списке текущего пользователя. |
| `updatePersonalSolutionData` | `PUT /api/v1/cases/{itemId}/personalsolutiondata` | Заменяет личные настройки элемента текущего пользователя (например, `favoriteOrder`). |
| `updatePublicity` | `PUT /api/v1/cases/{torrowId}/publicity` | только Personal, PublicWithRequest, PublicAvailable или Link. |
| `updateReminders` | `PUT /api/v1/cases/{itemId}/reminders` | заменяет весь список личных напоминаний текущего пользователя на элементе; `[]` очищает. Ответ — `ObjectInfo` личной связи пользователя с элементом, не самого элемента. |
| `updateSolutionData` | — | Полная запись настроек карточки без внутреннего чтения; имена типов переводятся в wire-коды. |
| `updateTags` | `PUT /api/v1/cases/{torrowId}/tags` | заменяет весь список тегов; `[]` очищает. |
| `updateTorrowAccountId` | `PUT /api/v1/cases/{torrowId}/torrowaccount/id` | тело: JSON-string account id. |
| `updateUniqueName` | `PUT /api/v1/cases/{itemId}/uniquename` | Задаёт уникальное имя элемента — короткий публичный адрес (`getByUniqueName` читает по нему). |

## client.cases.storage

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `generateFileId` | — | Id нового файла (тип **File**) в шарде владельца, без запроса к API. Загружайте файл в puturl того элемента, к которому он будет прикреплён, и передавайте его id как `ownerTorrowId`. |
| `getImageInfo` | — | Полная карточка без аватара → null (1 GET); иначе FileInfo из image/info (2 GET). Требуется доступ к Full. |
| `getImagePutUrl` | `GET /api/v1/cases/{itemId}/image/puturl` | presigned URL для загрузки аватара. |
| `uploadImage` | — | Загружает файл аватара: `image/puturl` + PUT байтов. Возвращает ссылку `{ id }` для `image` в create/patch. Сам элемент не меняется. Файл загружается в puturl элемента `itemId` (он может ещё не существовать — так загружают файл до create); прикрепить его можно только к этому элементу. Файл, не попавший в элемент (например, после неудачного create), остаётся непривязанным: SDK и сервер его не удаляют. Основной путь установки аватара — `prepareAndUploadFiles` фасада. Права на загрузку — как у {@link getImagePutUrl}: изменение существующего элемента или вход для ещё не созданного; без `Authorization` — `AuthenticationRequired`. |

## client.contacts

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `addTags` | — | Добавляет теги, которых ещё нет: `GET` → `PUT .../tags` с проверкой прочитанной версии; остальные теги не меняются. Все теги уже есть — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (`BehaviorSettingsTag`, путь `tags[i]`); их меняет `updateBehaviorSettings`. |
| `clearReminders` | — | Удаляет все личные напоминания текущего пользователя на элементе — `updateReminders(itemId, [])`. |
| `create` | `POST /api/v1/contacts` | Начальная публичность задаётся через `options.publicityType`; при пропуске SDK отправляет `Personal`. |
| `declineAccess` | `PUT /api/v1/contacts/{torrowId}/participation/declineaccess` | владелец отклоняет запрос доступа. **`Requested`** → **`Declined`**. Body: `profileIds[]`; query **`userMessage`**. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `delete` | `DELETE /api/v1/contacts/{id}` | удаляет элемент. Без опций удаляется только сам элемент: `cascade` и `withPinnedItems` по умолчанию `false`; `profileId` и `securityToken` эндпоинт не принимает (`InvalidInput`). |
| `editReminders` | — | Правит личные напоминания текущего пользователя на элементе одним вызовом: чтение элемента → `edit(builder)` над `personalInfo.personalReminders` (`add`, `update(rid, patch)`, `remove(rid)`, `clear`) → проверка `validatePersonalReminders` → одна запись `updateReminders`. Без изменений запись не выполняется (`changed: false`). |
| `generateId` | — | Id элемента этого домена до `create` / загрузки файлов: клиентская генерация без запроса к API. |
| `generateSecurityToken` | `POST /api/v1/contacts/{torrowId}/generatesecuritytoken` | токен для внешней ссылки. **`participantType: Reader`** — обычная ссылка; **`Owner`** — ссылка управления. Получатель сохраняет через {@link saveToMindMap} с `securityToken` в теле. Сам по себе Offered не создаёт. |
| `generateSurveyId` | `GET /api/v1/idgenerator/Survey` | серверный Torrow ID опроса для `solutionData.surveyId` ({@link updateSolutionData}, {@link patchSolutionData}). Тип `Survey` клиент сгенерировать не может: кода типа нет в упаковке ID SDK. |
| `get` | `GET /api/v1/contacts/{id}` | карточка элемента. |
| `getByUniqueName` | `GET /api/v1/contacts/uniquename/{uniqueName}` | элемент по уникальному имени, в той же модели, что `get`. `profileId` принимают services и cases; у прочих доменов — `InvalidInput` (`UnsupportedOption`). |
| `getParticipantsAnonymousCount` | `GET /api/v1/contacts/{torrowId}/participants/anonymous` | Число анонимных участников элемента. |
| `getParticipantsNonAnonymousCount` | `GET /api/v1/contacts/{torrowId}/participants/nonanonymous` | Число участников элемента, видимых по профилю (не анонимных); фильтры — в `query`. |
| `getShortUrl` | `POST /api/v1/contacts/{torrowId}/shorturl` | короткая URL элемента (`string`), без смены participation. |
| `getTimetable` | — | Исходное расписание по контакту (профиль/исполнитель) — `PUT /api/v1/contacts/{id}/timetable`. После чтения нужных серверных страниц повторы явно разворачивает `expandRecurringTimetableCases`; права на исходные строки проверяет сервер. |
| `getTimetableStatistics` | `POST /api/v1/contacts/timetable/statistics` | Статистика расписания (число событий по периодам) для элементов и периода из тела запроса. |
| `grantAccess` | `PUT /api/v1/contacts/{torrowId}/participation/grantaccess` | владелец принимает запрос доступа. **`Requested`** → **`Accepted`**. Body: `profileIds[]`. Не путать с {@link share}. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). Лимит элементов тарифа у владельца — тоже там (`name: "MAX_NUMBER_OF_PERSONAL_LINKS"`): метод не отказывает. |
| `invite` | `POST /api/v1/contacts/{torrowId}/invite` | короткая ссылка-приглашение для контакта от имени профиля `input.userProfileId` (тело — JSON-строка профиля); `communicationId` выбирает коммуникацию контакта. |
| `list` | `GET /api/v1/contacts/personallist` | страница личного списка текущего пользователя: `items` (не больше `take`) и `hasMore` (на сервере есть строка с позиции `skip + take`). Следующая страница — `skip + take` своего запроса, пока `hasMore`. `take` — размер страницы, любое целое ≥ 0 (omit или `null` — 20); `skip` — смещение, целое ≥ 0 (omit или `null` — 0); прочие поля query уходят в каждом запросе без изменений. |
| `listActivityStatuses` | `POST /api/v1/contacts/activitystatuslist` | Статусы активности (в сети, был недавно, …) пользователей контактов `itemIds`. |
| `listGroups` | `GET /api/v1/contacts/{parentId}/group/list` | группы родителя, доступные для включения дочерних элементов; **не** члены группы (они — `client.search.*(…, { groupIds })`). Сортировка — `ItemViewSortCondition` (OpenAPI всех доменов полного фасада). |
| `listItemGroups` | `GET /api/v1/contacts/{itemId}/groups` | **`GroupStatus[]`**: в каких группах состоит `itemId` **в контексте родителя** `parentId`. |
| `listParticipants` | `GET /api/v1/contacts/{torrowId}/participants` | список участников. Фильтры: **`participantStateList`** (`Offered` / `Requested` / `Accepted` / …), **`participantTypeList`**. Query-тип: {@link TorrowItemCoreFacadeTParticipantsQuery}. Флоу: `docs/guides/participation.md`. |
| `listTags` | `GET /api/v1/contacts/{torrowId}/tags` | Теги элемента со счётчиками использования; фильтр и страница — в `query`. |
| `patch` | — | Частично изменяет разрешённые поля обычного/профильного контакта: полный GET и максимум один CAS PUT, без retry/readback. Опции — {@link ItemWriteOptions} (`securityToken` уходит в GET и PUT, `profileId` не принимается). |
| `patchSolutionData` | — | Полный GET карточки → no-op либо один CAS PUT выбранных настроек с сохранением корректных соседей. |
| `patchTags` | — | Добавляет и удаляет теги одной записью: `GET` → `PUT .../tags` с проверкой прочитанной версии. Итог — текущие теги без `remove`, затем отсутствующие теги из `add` в порядке входа; уже имеющиеся при добавлении и отсутствующие при удалении игнорируются. Итог совпал с прочитанным (в том числе пустая правка) — запись не выполняется (`changed: false`). |
| `prepareAndUploadFiles` | — | Готовит фотографии и аватар контакта для `create` / `patch`: загружает новые файлы и возвращает фрагмент `{ photos, image? }`. Сам контакт не сохраняет. |
| `prepareFileUploadUrls` | — | То же, что `prepareAndUploadFiles`, но байты загружает клиент: метод получает presigned URL и возвращает `{ uploads, fragment, expiresAt }`. Новый файл задаётся описанием без байтов (`FileUploadDescriptor`), свой аватар — `options.avatar`. Правила списка `photos` и аватара те же; копия аватара — отдельная загрузка в `image/puturl`: из тех же байтов первой новой фотографии (тот же `entryIndex`) или копия прикреплённой фотографии (`FileUploadUrlSourceKind.Copy`: скачать по `copyFrom.url` и загрузить). |
| `reject` | `PUT /api/v1/contacts/{torrowId}/participation/reject` | body: **`profileId`**. |
| `rejectOffer` | `PUT /api/v1/contacts/{torrowId}/participation/rejectoffer` | invitee отклоняет приглашение. **`Offered`** → **`Rejected`**. Body: **`profileId`**. В UI часто только Hide announcement без этого вызова. |
| `removeFromPersonalList` | `DELETE /api/v1/contacts/personallist/{id}` | убирает элемент из личного списка текущего пользователя; сам элемент не удаляется. |
| `removeTags` | — | Удаляет перечисленные теги; отсутствующие игнорируются, остальные теги не меняются. `GET` → `PUT .../tags` с проверкой прочитанной версии; нечего удалять — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (путь `tags[i]`). |
| `requestAccess` | `PUT /api/v1/contacts/{torrowId}/participation/requestaccess` | запрос доступа (не-владелец). Body: **`profileId`**. Новый участник → **`Requested`**; некоторые существующие состояния → **`Accepted`**. Проверять возвращённый participantState; после Accepted заново прочитать элемент и проверить полноту содержимого. Владелец своего item вызвать не может. Дальше: {@link grantAccess} / {@link declineAccess} / {@link revokeAccessRequest}. |
| `revokeAccessRequest` | `PUT /api/v1/contacts/{torrowId}/participation/revokerequest` | requester отменяет свой запрос. **`Requested`** → **`Revoked`**. |
| `revokeOffer` | `PUT /api/v1/contacts/{torrowId}/participation/revokeoffer` | владелец отзывает приглашение. **`Offered`** → **`Revoked`**. Body: `profileIds[]`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `saveToMindMap` | `PUT /api/v1/contacts/{torrowId}/savetomindmap` | сохранить в личный список / mind map. Это же **accept** приглашения (`Offered` → `Accepted`); отдельного `acceptOffer` нет. Также: open/link save без одобрения; save по **`securityToken`** (Reader / Owner link). Флоу: `docs/guides/participation.md`. Тот же маршрут кладёт элемент в личную структуру (`parentItemId`, `offlinable`, `userProfileId`); размещение существующего элемента без участия — `client.links.attach` (см. `docs/guides/relations.md`). |
| `sendCommunicationCode` | `POST /api/v1/contacts/communication/sendcode` | Язык письма или SMS: `body.language`, если `ru` или `en`, иначе `Accept-Language` (`TorrowClientConfig.language`), иначе язык пользователя, иначе `ru`. |
| `sendLink` | `PUT /api/v1/contacts/{itemId}/sendlink` | in-app «вот ссылка» другому профилю. Announcement **`SendLinkOfItem`**. **Не** создаёт `Offered` и не меняет participation (не путать с {@link share}). |
| `setGroup` | `PUT /api/v1/contacts/{torrowId}/group/set` | Делает элемент группой: роли, которые могут включать в неё элементы, читать, искать и менять её элементы и подписчиков (`SetGroupItemReq`). |
| `share` | `PUT /api/v1/contacts/{torrowId}/participation/share` | владелец приглашает профили. Создаёт **`Offered`** (+ тип из body); invitee — announcement **`ShareItem`**. Принять = {@link saveToMindMap} (отдельного `acceptOffer` нет). Отозвать = {@link revokeOffer}. Флоу: `docs/guides/participation.md`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `unsetGroup` | `PUT /api/v1/contacts/{torrowId}/group/unset` | Снимает с элемента роль группы. |
| `update` | `PUT /api/v1/contacts/{body.id}` | полная запись. `options.versionToCheck` включает проверку версии на сервере (`VersionConflict` при несовпадении); `securityToken` — гостевой доступ. |
| `updateAccounts` | `PUT /api/v1/contacts/{torrowId}/updateaccounts` | Привязывает к элементу и отвязывает от него учётные записи (`accountId`, `include`); ответ — что включено и исключено. |
| `updateAlias` | `PUT /api/v1/contacts/{itemId}/alias` | Задаёт личный псевдоним элемента текущего пользователя (`null` снимает). |
| `updateContactProperties` | `PUT /api/v1/contacts/{contactId}/contactproperties` | Меняет свойства контакта (`contactProperties`: визитка, коммуникации) одним запросом. |
| `updateFeedbackOptions` | `PUT /api/v1/contacts/{torrowId}/feedbacks/options` | Задаёт вид отзывов элемента (`feedbackType`): какие оценки и сообщения отзывов принимаются. |
| `updateIntegrations` | `PUT /api/v1/contacts/{torrowId}/integrations` | Заменяет список интеграций элемента (`integrationIds` — id из `client.integrations`). |
| `updateLastUsageTime` | `PUT /api/v1/contacts/{itemId}/lastusagetime` | тело ISO date-time string. |
| `updateMasterInfo` | `PUT /api/v1/contacts/{torrowId}/masterinfo` | Задаёт мастер-элемент элемента и его версию (`masterItemId`, `masterItemVersion`). |
| `updateNotificationWayList` | `PUT /api/v1/contacts/{itemId}/notificationwaylist` | Заменяет способы доставки уведомлений текущего пользователя по элементу. |
| `updateOfflinable` | `PUT /api/v1/contacts/{itemId}/offlinable` | Включает или выключает доступность элемента офлайн для текущего пользователя. |
| `updateParticipationProfile` | `PUT /api/v1/contacts/{itemId}/participation/profile` | Меняет профиль, от имени которого текущий пользователь участвует в элементе. |
| `updateParticipationType` | `PUT /api/v1/contacts/{torrowId}/participation/{participantProfileId}/type` | Меняет тип участия (роль) участника `participantProfileId` в элементе: Owner, Manager, Participant, … |
| `updatePersonalListOrder` | `POST /api/v1/contacts/personallist/updateorder` | Меняет порядок элементов в личном списке текущего пользователя. |
| `updatePersonalSolutionData` | `PUT /api/v1/contacts/{itemId}/personalsolutiondata` | Заменяет личные настройки элемента текущего пользователя (например, `favoriteOrder`). |
| `updatePublicity` | `PUT /api/v1/contacts/{torrowId}/publicity` | только Personal, PublicWithRequest, PublicAvailable или Link. |
| `updateReminders` | `PUT /api/v1/contacts/{itemId}/reminders` | заменяет весь список личных напоминаний текущего пользователя на элементе; `[]` очищает. Ответ — `ObjectInfo` личной связи пользователя с элементом, не самого элемента. |
| `updateSolutionData` | — | Полная запись настроек карточки без внутреннего чтения; имена типов переводятся в wire-коды. |
| `updateTags` | `PUT /api/v1/contacts/{torrowId}/tags` | заменяет весь список тегов; `[]` очищает. |
| `updateTorrowAccountId` | `PUT /api/v1/contacts/{torrowId}/torrowaccount/id` | тело: JSON-string account id. |
| `updateUniqueName` | `PUT /api/v1/contacts/{itemId}/uniquename` | Задаёт уникальное имя элемента — короткий публичный адрес (`getByUniqueName` читает по нему). |
| `verifyCommunicationCode` | `POST /api/v1/contacts/communication/verify` | Проверяет код подтверждения, отправленный `sendCommunicationCode`. |

## client.contacts.storage

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `generateFileId` | — | Id нового файла (тип **File**) в шарде владельца, без запроса к API. Загружайте файл в puturl того элемента, к которому он будет прикреплён, и передавайте его id как `ownerTorrowId`. |
| `getImageInfo` | — | Полная карточка без аватара → null (1 GET); иначе FileInfo из image/info (2 GET). Требуется доступ к Full. |
| `getImagePutUrl` | `GET /api/v1/contacts/{itemId}/image/puturl` | presigned URL для загрузки аватара контакта. В отличие от других доменов принимает гостевой `options.securityToken`. Права: на существующий контакт — право на изменение (`UpdateItem`) пользователю или по токену; на ещё не созданный — только со входом (пользователь или JWT аккаунта без пользователя); подробно — {@link ContactFileUploadOptions.securityToken}. |
| `getPhotoInfo` | — | Читает выбранную фотографию контакта: Full-карточка и, при наличии связи, `GET .../photo/info`. |
| `getPhotoPutUrl` | `GET /api/v1/contacts/{itemId}/photo/puturl` | presigned URL для загрузки фотографии (`photos[]`). Права — как у {@link getImagePutUrl}. |
| `uploadImage` | — | Загружает файл аватара контакта: `image/puturl` + PUT байтов. Возвращает `{ id }` для `image` в create/patch. `securityToken` из опций передаётся в puturl. Правила id файла и непривязанных файлов — как у базового {@link ItemStorageFacet.uploadImage}. |
| `uploadPhoto` | — | Загружает фотографию контакта: `photo/puturl` + PUT байтов. Возвращает `{ id }` для `photos[]` в create/patch. `securityToken` из опций передаётся в puturl. Правила id файла и непривязанных файлов — как у {@link uploadImage}. |

## client.contexts

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `addTags` | — | Добавляет теги, которых ещё нет: `GET` → `PUT .../tags` с проверкой прочитанной версии; остальные теги не меняются. Все теги уже есть — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (`BehaviorSettingsTag`, путь `tags[i]`); их меняет `updateBehaviorSettings`. |
| `clearReminders` | — | Удаляет все личные напоминания текущего пользователя на элементе — `updateReminders(itemId, [])`. |
| `create` | `POST /api/v1/contexts` | `parentId` эндпоинт не принимает (`InvalidInput`). |
| `declineAccess` | `PUT /api/v1/contexts/{torrowId}/participation/declineaccess` | владелец отклоняет запрос доступа. **`Requested`** → **`Declined`**. Body: `profileIds[]`; query **`userMessage`**. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `delete` | `DELETE /api/v1/contexts/{id}` | удаляет элемент. Без опций удаляется только сам элемент: `cascade` и `withPinnedItems` по умолчанию `false`; `profileId` и `securityToken` эндпоинт не принимает (`InvalidInput`). |
| `editReminders` | — | Правит личные напоминания текущего пользователя на элементе одним вызовом: чтение элемента → `edit(builder)` над `personalInfo.personalReminders` (`add`, `update(rid, patch)`, `remove(rid)`, `clear`) → проверка `validatePersonalReminders` → одна запись `updateReminders`. Без изменений запись не выполняется (`changed: false`). |
| `generateId` | — | Id элемента этого домена до `create` / загрузки файлов: клиентская генерация без запроса к API. |
| `generateSecurityToken` | `POST /api/v1/contexts/{torrowId}/generatesecuritytoken` | токен для внешней ссылки. **`participantType: Reader`** — обычная ссылка; **`Owner`** — ссылка управления. Получатель сохраняет через {@link saveToMindMap} с `securityToken` в теле. Сам по себе Offered не создаёт. |
| `generateSurveyId` | `GET /api/v1/idgenerator/Survey` | серверный Torrow ID опроса для `solutionData.surveyId` ({@link updateSolutionData}, {@link patchSolutionData}). Тип `Survey` клиент сгенерировать не может: кода типа нет в упаковке ID SDK. |
| `get` | `GET /api/v1/contexts/{id}` | карточка элемента. |
| `getByUniqueName` | `GET /api/v1/contexts/uniquename/{uniqueName}` | элемент по уникальному имени, в той же модели, что `get`. `profileId` принимают services и cases; у прочих доменов — `InvalidInput` (`UnsupportedOption`). |
| `getParticipantsAnonymousCount` | `GET /api/v1/contexts/{torrowId}/participants/anonymous` | Число анонимных участников элемента. |
| `getParticipantsNonAnonymousCount` | `GET /api/v1/contexts/{torrowId}/participants/nonanonymous` | Число участников элемента, видимых по профилю (не анонимных); фильтры — в `query`. |
| `getShortUrl` | `POST /api/v1/contexts/{torrowId}/shorturl` | короткая URL элемента (`string`), без смены participation. |
| `grantAccess` | `PUT /api/v1/contexts/{torrowId}/participation/grantaccess` | владелец принимает запрос доступа. **`Requested`** → **`Accepted`**. Body: `profileIds[]`. Не путать с {@link share}. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). Лимит элементов тарифа у владельца — тоже там (`name: "MAX_NUMBER_OF_PERSONAL_LINKS"`): метод не отказывает. |
| `list` | `GET /api/v1/contexts/personallist` | страница личного списка текущего пользователя: `items` (не больше `take`) и `hasMore` (на сервере есть строка с позиции `skip + take`). Следующая страница — `skip + take` своего запроса, пока `hasMore`. `take` — размер страницы, любое целое ≥ 0 (omit или `null` — 20); `skip` — смещение, целое ≥ 0 (omit или `null` — 0); прочие поля query уходят в каждом запросе без изменений. |
| `listGroups` | `GET /api/v1/contexts/{parentId}/group/list` | группы родителя, доступные для включения дочерних элементов; **не** члены группы (они — `client.search.*(…, { groupIds })`). Сортировка — `ItemViewSortCondition` (OpenAPI всех доменов полного фасада). |
| `listItemGroups` | `GET /api/v1/contexts/{itemId}/groups` | **`GroupStatus[]`**: в каких группах состоит `itemId` **в контексте родителя** `parentId`. |
| `listParticipants` | `GET /api/v1/contexts/{torrowId}/participants` | список участников. Фильтры: **`participantStateList`** (`Offered` / `Requested` / `Accepted` / …), **`participantTypeList`**. Query-тип: {@link TorrowItemCoreFacadeTParticipantsQuery}. Флоу: `docs/guides/participation.md`. |
| `listTags` | `GET /api/v1/contexts/{torrowId}/tags` | Теги элемента со счётчиками использования; фильтр и страница — в `query`. |
| `patch` | — | Частично изменяет name/image/color/description: полный GET и максимум один CAS PUT; пропущенные поля сохраняются, retry/readback отсутствуют. |
| `patchSolutionData` | — | Полный GET карточки → no-op либо один CAS PUT выбранных настроек с сохранением корректных соседей. |
| `patchTags` | — | Добавляет и удаляет теги одной записью: `GET` → `PUT .../tags` с проверкой прочитанной версии. Итог — текущие теги без `remove`, затем отсутствующие теги из `add` в порядке входа; уже имеющиеся при добавлении и отсутствующие при удалении игнорируются. Итог совпал с прочитанным (в том числе пустая правка) — запись не выполняется (`changed: false`). |
| `prepareAndUploadFiles` | — | Готовит аватар элемента для `create` / `patch`: загружает новый файл и возвращает фрагмент `{ image? }`. Сам элемент не сохраняет. Набор — не больше одного файла, и он сам становится аватаром `image`: новый файл → `{ image: { id } }`; `[current.image]` → `{}`; пустой набор (`null` / `[]`) при `current.image` → `{ image: null }`, иначе `{}`. Формат файла не проверяется. `options.avatarTransform` (сжатие) получает новый файл до загрузки; загружается его результат. Иконка-пресет контекста: `{ body: buildContextIconSvgBytes(...), fileName: "{preset}.svg" }`. Проверки до HTTP (`InvalidInput`): `entries === undefined`, больше одного файла, прикреплённый файл без `current` или не равный `current.image`. Файл, загруженный перед неудачным create, остаётся непривязанным. |
| `prepareFileUploadUrls` | — | То же, что `prepareAndUploadFiles`, но байты загружает клиент: метод получает presigned URL и возвращает `{ uploads, fragment, expiresAt }`. Новый файл задаётся описанием без байтов (`FileUploadDescriptor`: `fileName`, `contentType?`, `fileSize?`, `clientKey?`). Правила набора те же: один файл, `[current.image]` → без изменений, пустой набор при `current.image` → `image: null`. |
| `reject` | `PUT /api/v1/contexts/{torrowId}/participation/reject` | body: **`profileId`**. |
| `rejectOffer` | `PUT /api/v1/contexts/{torrowId}/participation/rejectoffer` | invitee отклоняет приглашение. **`Offered`** → **`Rejected`**. Body: **`profileId`**. В UI часто только Hide announcement без этого вызова. |
| `removeFromPersonalList` | `DELETE /api/v1/contexts/personallist/{id}` | убирает элемент из личного списка текущего пользователя; сам элемент не удаляется. |
| `removeTags` | — | Удаляет перечисленные теги; отсутствующие игнорируются, остальные теги не меняются. `GET` → `PUT .../tags` с проверкой прочитанной версии; нечего удалять — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (путь `tags[i]`). |
| `requestAccess` | `PUT /api/v1/contexts/{torrowId}/participation/requestaccess` | запрос доступа (не-владелец). Body: **`profileId`**. Новый участник → **`Requested`**; некоторые существующие состояния → **`Accepted`**. Проверять возвращённый participantState; после Accepted заново прочитать элемент и проверить полноту содержимого. Владелец своего item вызвать не может. Дальше: {@link grantAccess} / {@link declineAccess} / {@link revokeAccessRequest}. |
| `revokeAccessRequest` | `PUT /api/v1/contexts/{torrowId}/participation/revokerequest` | requester отменяет свой запрос. **`Requested`** → **`Revoked`**. |
| `revokeOffer` | `PUT /api/v1/contexts/{torrowId}/participation/revokeoffer` | владелец отзывает приглашение. **`Offered`** → **`Revoked`**. Body: `profileIds[]`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `saveToMindMap` | `PUT /api/v1/contexts/{torrowId}/savetomindmap` | сохранить в личный список / mind map. Это же **accept** приглашения (`Offered` → `Accepted`); отдельного `acceptOffer` нет. Также: open/link save без одобрения; save по **`securityToken`** (Reader / Owner link). Флоу: `docs/guides/participation.md`. Тот же маршрут кладёт элемент в личную структуру (`parentItemId`, `offlinable`, `userProfileId`); размещение существующего элемента без участия — `client.links.attach` (см. `docs/guides/relations.md`). |
| `sendLink` | `PUT /api/v1/contexts/{itemId}/sendlink` | in-app «вот ссылка» другому профилю. Announcement **`SendLinkOfItem`**. **Не** создаёт `Offered` и не меняет participation (не путать с {@link share}). |
| `setGroup` | `PUT /api/v1/contexts/{torrowId}/group/set` | Делает элемент группой: роли, которые могут включать в неё элементы, читать, искать и менять её элементы и подписчиков (`SetGroupItemReq`). |
| `share` | `PUT /api/v1/contexts/{torrowId}/participation/share` | владелец приглашает профили. Создаёт **`Offered`** (+ тип из body); invitee — announcement **`ShareItem`**. Принять = {@link saveToMindMap} (отдельного `acceptOffer` нет). Отозвать = {@link revokeOffer}. Флоу: `docs/guides/participation.md`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `unsetGroup` | `PUT /api/v1/contexts/{torrowId}/group/unset` | Снимает с элемента роль группы. |
| `update` | `PUT /api/v1/contexts/{body.id}` | `options.versionToCheck` включает проверку версии на сервере. |
| `updateAccounts` | `PUT /api/v1/contexts/{torrowId}/updateaccounts` | Привязывает к элементу и отвязывает от него учётные записи (`accountId`, `include`); ответ — что включено и исключено. |
| `updateAlias` | `PUT /api/v1/contexts/{itemId}/alias` | Задаёт личный псевдоним элемента текущего пользователя (`null` снимает). |
| `updateFeedbackOptions` | `PUT /api/v1/contexts/{torrowId}/feedbacks/options` | Задаёт вид отзывов элемента (`feedbackType`): какие оценки и сообщения отзывов принимаются. |
| `updateIntegrations` | `PUT /api/v1/contexts/{torrowId}/integrations` | Заменяет список интеграций элемента (`integrationIds` — id из `client.integrations`). |
| `updateLastUsageTime` | `PUT /api/v1/contexts/{itemId}/lastusagetime` | тело ISO date-time string. |
| `updateMasterInfo` | `PUT /api/v1/contexts/{torrowId}/masterinfo` | Задаёт мастер-элемент элемента и его версию (`masterItemId`, `masterItemVersion`). |
| `updateNotificationWayList` | `PUT /api/v1/contexts/{itemId}/notificationwaylist` | Заменяет способы доставки уведомлений текущего пользователя по элементу. |
| `updateOfflinable` | `PUT /api/v1/contexts/{itemId}/offlinable` | Включает или выключает доступность элемента офлайн для текущего пользователя. |
| `updateParticipationProfile` | `PUT /api/v1/contexts/{itemId}/participation/profile` | Меняет профиль, от имени которого текущий пользователь участвует в элементе. |
| `updateParticipationType` | `PUT /api/v1/contexts/{torrowId}/participation/{participantProfileId}/type` | Меняет тип участия (роль) участника `participantProfileId` в элементе: Owner, Manager, Participant, … |
| `updatePersonalListOrder` | `POST /api/v1/contexts/personallist/updateorder` | Меняет порядок элементов в личном списке текущего пользователя. |
| `updatePersonalSolutionData` | `PUT /api/v1/contexts/{itemId}/personalsolutiondata` | Заменяет личные настройки элемента текущего пользователя (например, `favoriteOrder`). |
| `updatePublicity` | `PUT /api/v1/contexts/{torrowId}/publicity` | только Personal, PublicWithRequest, PublicAvailable или Link. |
| `updateReminders` | `PUT /api/v1/contexts/{itemId}/reminders` | заменяет весь список личных напоминаний текущего пользователя на элементе; `[]` очищает. Ответ — `ObjectInfo` личной связи пользователя с элементом, не самого элемента. |
| `updateSolutionData` | — | Полная запись настроек карточки без внутреннего чтения; имена типов переводятся в wire-коды. |
| `updateTags` | `PUT /api/v1/contexts/{torrowId}/tags` | заменяет весь список тегов; `[]` очищает. |
| `updateTorrowAccountId` | `PUT /api/v1/contexts/{torrowId}/torrowaccount/id` | тело: JSON-string account id. |
| `updateUniqueName` | `PUT /api/v1/contexts/{itemId}/uniquename` | Задаёт уникальное имя элемента — короткий публичный адрес (`getByUniqueName` читает по нему). |

## client.contexts.storage

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `generateFileId` | — | Id нового файла (тип **File**) в шарде владельца, без запроса к API. Загружайте файл в puturl того элемента, к которому он будет прикреплён, и передавайте его id как `ownerTorrowId`. |
| `getImageInfo` | — | Полная карточка без аватара → null (1 GET); иначе FileInfo из image/info (2 GET). Требуется доступ к Full. |
| `getImagePutUrl` | `GET /api/v1/contexts/{itemId}/image/puturl` | presigned URL для загрузки аватара. |
| `uploadImage` | — | Загружает файл аватара: `image/puturl` + PUT байтов. Возвращает ссылку `{ id }` для `image` в create/patch. Сам элемент не меняется. Файл загружается в puturl элемента `itemId` (он может ещё не существовать — так загружают файл до create); прикрепить его можно только к этому элементу. Файл, не попавший в элемент (например, после неудачного create), остаётся непривязанным: SDK и сервер его не удаляют. Основной путь установки аватара — `prepareAndUploadFiles` фасада. Права на загрузку — как у {@link getImagePutUrl}: изменение существующего элемента или вход для ещё не созданного; без `Authorization` — `AuthenticationRequired`. |

## client.exportImport

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `exportSubgraph` | `POST /api/v1/export` | Экспортирует подграф элементов (элемент и связанные с ним) в файл для переноса или копирования. |
| `importByUniqueName` | `POST /api/v1/importbyuniquename` | Импортирует (копирует) подграф опубликованного элемента по его уникальному имени. |
| `importFromFile` | `POST /api/v1/import` | Импортирует подграф элементов из файла экспорта. |

## client.externalConnections

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `create` | `POST /api/v1/externalauths` | Подключает внешнюю учётную запись (внешнюю авторизацию) к текущему пользователю. |
| `delete` | `DELETE /api/v1/externalauths/{externalAuthId}` | Отключает внешнюю учётную запись. |
| `get` | `GET /api/v1/externalauths/{torrowId}` | Внешнее подключение по id. |
| `list` | `GET /api/v1/externalauths/all` | внешние авторизации пользователя. |

## client.feedback

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `createFeedback` | `POST /api/v1/item/{torrowId}/feedbacks/newmessage` | новое сообщение отзыва. |
| `deleteFeedback` | `DELETE /api/v1/item/{torrowId}/feedbacks/{messageId}` | Удаляет сообщение отзыва об элементе. |
| `deleteUserFeedback` | `DELETE /api/v1/item/{torrowId}/userfeedback` | удаляет отзыв текущего пользователя; `query.messageId` — сообщение отзыва (необязательный query OpenAPI). |
| `getFeedback` | `GET /api/v1/item/{torrowId}/feedbacks/{messageId}` | Сообщение отзыва об элементе по id сообщения. |
| `getUserFeedback` | `GET /api/v1/item/{torrowId}/userfeedback` | отзыв текущего пользователя. |
| `listFeedbackReplies` | `GET /api/v1/item/{torrowId}/feedbacks/{messageId}/replies` | массив **`Feedback`** (не `ItemFeedback`). |
| `listFeedbacks` | `GET /api/v1/item/{torrowId}/feedbacks` | отзывы элемента. |
| `replyToFeedback` | `POST /api/v1/item/{torrowId}/feedbacks/{messageId}/reply` | ответ на сообщение отзыва. |
| `updateFeedback` | `PUT /api/v1/item/{torrowId}/feedbacks/{messageId}` | правка сообщения отзыва. |
| `updateUserFeedback` | `PUT /api/v1/item/{torrowId}/userfeedback` | создаёт или заменяет оценку и отзыв текущего пользователя. Поля `input` уходят query-параметрами, как объявляет OpenAPI. |

## client.groups

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `exclude` | `PUT /api/v1/{domain}/exclude/fromgroups` | исключить элементы из групп; домен — по `itemIds`. |
| `include` | `PUT /api/v1/{domain}/include/togroups` | включить элементы в группы; домен — по `groupIds` (все одного типа). Членство после записи проверяйте через `client.search` с `groupIds` (индекс асинхронный). |
| `update` | `PUT /api/v1/{domain}/{itemId}/updategroups` | включить или исключить **один** элемент в нескольких группах в контексте родителя (переключатель групп в приложении Torrow). Домен — по `itemId`; `parentId`, `tags`, `alias` уходят query-параметрами, изменения членства — телом. |

## client.integrations

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `create` | `POST /api/v1/integrations` | Создаёт интеграцию (подключение внешней системы: платёжный провайдер, замок, мессенджер, …). |
| `delete` | `DELETE /api/v1/integrations/{integrationId}` | Удаляет интеграцию. |
| `list` | `GET /api/v1/integrations/list` | Интеграции текущего пользователя; фильтры — в `query`. Id интеграций задаются элементам через `updateIntegrations`. |
| `update` | `PUT /api/v1/integrations/{body.id}` | Изменяет интеграцию (id — в теле). |

## client.links

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `attach` | — | Создаёт одну пару. Backend может сначала снять противоположный вид без общей транзакции. |
| `detach` | — | Снимает только запрошенную пару и вид, без readback или повтора. |
| `get` | — | Читает ровно одну пару; HTTP-отказ, включая 404, не доказывает отсутствие связи. |
| `list` | — | Представления дочерних элементов одного типа: `GET /api/v1/{domain}/{parentId}/views/{user\|pinned}` или, для User без `parentId`, все личные представления домена (`GET /api/v1/{domain}/views/user`). |
| `pin` | `POST /api/v1/{domain}/{parentId}/views/user/{childId}/pin` | переход **User → Pinned** той же пары. Backend сначала снимает User-связь, затем создаёт Pinned; общей транзакции нет. Query `alias` маршрут принимает, но текущий сервер его не применяет. |
| `reorder` | — | Изменяет явные веса одним серверным вызовом; результат каждого ребёнка проверяется отдельно. |
| `unpin` | — | Переход **Pinned → User** той же пары. Для контактов API использует сегмент `pinned` (`…/views/pinned/{childId}/unpin`), для остальных доменов — `user`. Backend сначала снимает Pinned-связь, затем создаёт User; общей транзакции нет. Query `alias` не применяется сервером. |
| `update` | — | Обновляет свойства существующей точной пары (Pinned: alias/tags/order; User: только order). |

## client.loyalty.cards

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `addTags` | — | Добавляет теги, которых ещё нет: `GET` → `PUT .../tags` с проверкой прочитанной версии; остальные теги не меняются. Все теги уже есть — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (`BehaviorSettingsTag`, путь `tags[i]`); их меняет `updateBehaviorSettings`. |
| `createSubscription` | `POST /api/v1/loyaltycards/{loyaltyCardId}/subscription` | От языка запроса не зависит. |
| `declineAccess` | `PUT /api/v1/loyaltycards/{torrowId}/participation/declineaccess` | владелец отклоняет запрос доступа. **`Requested`** → **`Declined`**. Body: `profileIds[]`; query **`userMessage`**. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `delete` | `DELETE /api/v1/loyaltycards/{id}` | удаляет элемент. Без опций удаляется только сам элемент: `cascade` и `withPinnedItems` по умолчанию `false`; `profileId` и `securityToken` эндпоинт не принимает (`InvalidInput`). |
| `generateId` | — | Id элемента этого домена до `create` / загрузки файлов: клиентская генерация без запроса к API. |
| `generateSecurityToken` | `POST /api/v1/loyaltycards/{torrowId}/generatesecuritytoken` | токен для внешней ссылки. **`participantType: Reader`** — обычная ссылка; **`Owner`** — ссылка управления. Получатель сохраняет через {@link saveToMindMap} с `securityToken` в теле. Сам по себе Offered не создаёт. |
| `generateSurveyId` | `GET /api/v1/idgenerator/Survey` | серверный Torrow ID опроса для `solutionData.surveyId` ({@link updateSolutionData}, {@link patchSolutionData}). Тип `Survey` клиент сгенерировать не может: кода типа нет в упаковке ID SDK. |
| `get` | `GET /api/v1/loyaltycards/{id}` | карточка элемента. |
| `getBalance` | `GET /api/v1/loyaltycards/{torrowId}/balance` | Названия продуктов — на языке запроса (`TorrowClientConfig.language`), иначе вариант `default` (docs/guides/request-language.md). |
| `getByUniqueName` | `GET /api/v1/loyaltycards/uniquename/{uniqueName}` | элемент по уникальному имени, в той же модели, что `get`. `profileId` принимают services и cases; у прочих доменов — `InvalidInput` (`UnsupportedOption`). |
| `getParticipantsCount` | `GET /api/v1/loyaltycards/{torrowId}/participants/count` | Число участников элемента; фильтры — в `query`. |
| `getShortUrl` | `POST /api/v1/loyaltycards/{torrowId}/shorturl` | короткая URL элемента (`string`), без смены participation. |
| `getSubscriptionBalance` | `GET /api/v1/loyaltycards/{torrowId}/subscriptions/{subscriptionId}/balance` | Названия продуктов — на языке запроса (`TorrowClientConfig.language`), иначе вариант `default` (docs/guides/request-language.md). |
| `getSubscriptionTransactions` | `GET /api/v1/loyaltycards/{torrowId}/subscriptions/{subscriptionId}/transactions` | Названия продуктов — на языке запроса (`TorrowClientConfig.language`), иначе вариант `default` (docs/guides/request-language.md). |
| `getTimetable` | — | Расписание по карте — `PUT /api/v1/loyaltycards/{torrowId}/timetable`. Возвращает исходные строки сервера; после чтения нужных страниц повторы явно разворачивает `expandRecurringTimetableCases`. Права на исходные строки проверяет сервер. |
| `getTimetableStatistics` | `POST /api/v1/loyaltycards/timetable/statistics` | Статистика расписания (число событий по периодам) для элементов и периода из тела запроса. |
| `grantAccess` | `PUT /api/v1/loyaltycards/{torrowId}/participation/grantaccess` | владелец принимает запрос доступа. **`Requested`** → **`Accepted`**. Body: `profileIds[]`. Не путать с {@link share}. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). Лимит элементов тарифа у владельца — тоже там (`name: "MAX_NUMBER_OF_PERSONAL_LINKS"`): метод не отказывает. |
| `list` | `GET /api/v1/loyaltycards/personallist` | страница личного списка текущего пользователя: `items` (не больше `take`) и `hasMore` (на сервере есть строка с позиции `skip + take`). Следующая страница — `skip + take` своего запроса, пока `hasMore`. `take` — размер страницы, любое целое ≥ 0 (omit или `null` — 20); `skip` — смещение, целое ≥ 0 (omit или `null` — 0); прочие поля query уходят в каждом запросе без изменений. |
| `listParticipants` | `GET /api/v1/loyaltycards/{torrowId}/participants` | список участников. Фильтры: **`participantStateList`** (`Offered` / `Requested` / `Accepted` / …), **`participantTypeList`**. Query-тип: {@link TorrowItemCoreFacadeTParticipantsQuery}. Флоу: `docs/guides/participation.md`. |
| `listTransactions` | `GET /api/v1/loyaltycards/{torrowId}/transactions` | Названия продуктов — на языке запроса (`TorrowClientConfig.language`), иначе вариант `default` (docs/guides/request-language.md). |
| `patch` | — | Изменяет выбранные поля карты через Full GET и максимум один CAS PUT. Пропуск сохраняет поле; вложенные значения заменяются целиком. Name/image производные. Номер карты доступен только для чтения. Повторов и контрольного чтения после записи нет. Effects описывают root write, а не транзакцию файлов, очередей и финансов. |
| `patchSolutionData` | — | Полный GET карточки → no-op либо один CAS PUT выбранных настроек с сохранением корректных соседей. |
| `patchTags` | — | Добавляет и удаляет теги одной записью: `GET` → `PUT .../tags` с проверкой прочитанной версии. Итог — текущие теги без `remove`, затем отсутствующие теги из `add` в порядке входа; уже имеющиеся при добавлении и отсутствующие при удалении игнорируются. Итог совпал с прочитанным (в том числе пустая правка) — запись не выполняется (`changed: false`). |
| `reject` | `PUT /api/v1/loyaltycards/{torrowId}/participation/reject` | body: **`profileId`**. |
| `rejectOffer` | `PUT /api/v1/loyaltycards/{torrowId}/participation/rejectoffer` | invitee отклоняет приглашение. **`Offered`** → **`Rejected`**. Body: **`profileId`**. В UI часто только Hide announcement без этого вызова. |
| `removeFromPersonalList` | `DELETE /api/v1/loyaltycards/personallist/{id}` | убирает элемент из личного списка текущего пользователя; сам элемент не удаляется. |
| `removeTags` | — | Удаляет перечисленные теги; отсутствующие игнорируются, остальные теги не меняются. `GET` → `PUT .../tags` с проверкой прочитанной версии; нечего удалять — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (путь `tags[i]`). |
| `requestAccess` | `PUT /api/v1/loyaltycards/{torrowId}/participation/requestaccess` | запрос доступа (не-владелец). Body: **`profileId`**. Новый участник → **`Requested`**; некоторые существующие состояния → **`Accepted`**. Проверять возвращённый participantState; после Accepted заново прочитать элемент и проверить полноту содержимого. Владелец своего item вызвать не может. Дальше: {@link grantAccess} / {@link declineAccess} / {@link revokeAccessRequest}. |
| `revokeAccessRequest` | `PUT /api/v1/loyaltycards/{torrowId}/participation/revokerequest` | requester отменяет свой запрос. **`Requested`** → **`Revoked`**. |
| `revokeOffer` | `PUT /api/v1/loyaltycards/{torrowId}/participation/revokeoffer` | владелец отзывает приглашение. **`Offered`** → **`Revoked`**. Body: `profileIds[]`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `saveToMindMap` | `PUT /api/v1/loyaltycards/{torrowId}/savetomindmap` | сохранить в личный список / mind map. Это же **accept** приглашения (`Offered` → `Accepted`); отдельного `acceptOffer` нет. Также: open/link save без одобрения; save по **`securityToken`** (Reader / Owner link). Флоу: `docs/guides/participation.md`. Тот же маршрут кладёт элемент в личную структуру (`parentItemId`, `offlinable`, `userProfileId`); размещение существующего элемента без участия — `client.links.attach` (см. `docs/guides/relations.md`). |
| `sendLink` | `PUT /api/v1/loyaltycards/{itemId}/sendlink` | in-app «вот ссылка» другому профилю. Announcement **`SendLinkOfItem`**. **Не** создаёт `Offered` и не меняет participation (не путать с {@link share}). |
| `setGroup` | `PUT /api/v1/loyaltycards/{torrowId}/group/set` | Делает элемент группой: роли, которые могут включать в неё элементы, читать, искать и менять её элементы и подписчиков (`SetGroupItemReq`). |
| `share` | `PUT /api/v1/loyaltycards/{torrowId}/participation/share` | владелец приглашает профили. Создаёт **`Offered`** (+ тип из body); invitee — announcement **`ShareItem`**. Принять = {@link saveToMindMap} (отдельного `acceptOffer` нет). Отозвать = {@link revokeOffer}. Флоу: `docs/guides/participation.md`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `unsetGroup` | `PUT /api/v1/loyaltycards/{torrowId}/group/unset` | Снимает с элемента роль группы. |
| `update` | `PUT /api/v1/loyaltycards/{body.id}` | server-owned cardNumber исключается из копии тела. `options.versionToCheck` включает проверку версии на сервере. `contactInformation` у карты без контактных данных можно не передавать (`null` и `{ fields: [] }` равносильны). У карты с данными их нужно передать непустыми, иначе `InvalidInput` с `http.apiErrorName === ApiErrorName.LoyaltyCardContactInformationRequired`: стереть данные сервер не позволяет. Названия продуктов в ответе — на языке запроса. |
| `updateAlias` | `PUT /api/v1/loyaltycards/{itemId}/alias` | Задаёт личный псевдоним элемента текущего пользователя (`null` снимает). |
| `updateIntegrations` | `PUT /api/v1/loyaltycards/{torrowId}/integrations` | Заменяет список интеграций элемента (`integrationIds` — id из `client.integrations`). |
| `updateLastUsageTime` | `PUT /api/v1/loyaltycards/{itemId}/lastusagetime` | тело ISO date-time string. |
| `updateMasterInfo` | `PUT /api/v1/loyaltycards/{torrowId}/masterinfo` | Задаёт мастер-элемент элемента и его версию (`masterItemId`, `masterItemVersion`). |
| `updateNotificationWayList` | `PUT /api/v1/loyaltycards/{itemId}/notificationwaylist` | в OpenAPI есть у **loyaltycards**, но не у **loyaltysystems**, поэтому метод не вынесен в общий {@link TorrowItemCoreFacade}. |
| `updateParticipationProfile` | `PUT /api/v1/loyaltycards/{itemId}/participation/profile` | Меняет профиль, от имени которого текущий пользователь участвует в элементе. |
| `updateParticipationType` | `PUT /api/v1/loyaltycards/{torrowId}/participation/{participantProfileId}/type` | Меняет тип участия (роль) участника `participantProfileId` в элементе: Owner, Manager, Participant, … |
| `updatePersonalListOrder` | `POST /api/v1/loyaltycards/personallist/updateorder` | Меняет порядок элементов в личном списке текущего пользователя. |
| `updatePersonalSolutionData` | `PUT /api/v1/loyaltycards/{itemId}/personalsolutiondata` | Заменяет личные настройки элемента текущего пользователя (например, `favoriteOrder`). |
| `updatePublicity` | `PUT /api/v1/loyaltycards/{torrowId}/publicity` | только Personal, PublicWithRequest, PublicAvailable или Link. |
| `updateSolutionData` | — | Полная запись настроек карточки без внутреннего чтения; имена типов переводятся в wire-коды. |
| `updateTags` | `PUT /api/v1/loyaltycards/{torrowId}/tags` | заменяет весь список тегов; `[]` очищает. |
| `updateTorrowAccountId` | `PUT /api/v1/loyaltycards/{torrowId}/torrowaccount/id` | тело: JSON-string account id. |
| `updateUniqueName` | `PUT /api/v1/loyaltycards/{itemId}/uniquename` | Задаёт уникальное имя элемента — короткий публичный адрес (`getByUniqueName` читает по нему). |

## client.loyalty.cards.storage

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `getImageInfo` | — | Отображаемый аватар из свежей Full-карточки за один GET; отсутствие → null. Сервер уже применил наследование изображения программы. image/info читает собственный файл карты, поэтому не используется. Для обновления URL повторить getter; refreshUrl не вызывается. |
| `getSubscriptionImageInfo` | — | Изображение выбранной подписки из одного GET Full-карты; отсутствие → null. |
| `uploadSubscriptionImage` | — | Загружает картинку подписки карты: `GET /api/v1/loyaltycards/{itemId}/image/puturl` + PUT байтов. Возвращает `{ id }` для `subscriptions[].image` в `loyaltyCards.patch(itemId, { subscriptions })`; сама карта не меняется. Файл грузится в puturl **этой карты** (по умолчанию `fileId` в её шарде): при patch сервер прикрепит его к карте; файл программы или другого элемента сервер отклонит (`FileNotChecked`). Старый собственный файл подписки сервер удаляет при замене, общий файл шаблона программы — нет. Менять подписки карты может участник с правом `UpdateItem` (владелец, менеджер программы), не держатель карты. `image/puturl` карты используется только для картинок подписок: аватар карты сервер не записывает. Файл, не попавший в карту, остаётся непривязанным: SDK и сервер его не удаляют. |

## client.loyalty.systems

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `addTags` | — | Добавляет теги, которых ещё нет: `GET` → `PUT .../tags` с проверкой прочитанной версии; остальные теги не меняются. Все теги уже есть — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (`BehaviorSettingsTag`, путь `tags[i]`); их меняет `updateBehaviorSettings`. |
| `create` | `POST /api/v1/loyaltysystems` | Создаёт элемент домена из тела запроса и возвращает созданную карточку. |
| `createLoyaltyCard` | `POST /api/v1/loyaltysystems/{loyaltySystemId}/loyaltycard` | выпуск **`LoyaltyCardItem`**. Тело **`CreateLoyaltyCardReq`**: обязателен **`profileId`**; **`basisItemId`** — id элемента-основания (напр. заказ), от которого создают карту и абонемент (MCP **`CreateLoyaltyCardReq`**). |
| `declineAccess` | `PUT /api/v1/loyaltysystems/{torrowId}/participation/declineaccess` | владелец отклоняет запрос доступа. **`Requested`** → **`Declined`**. Body: `profileIds[]`; query **`userMessage`**. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `delete` | `DELETE /api/v1/loyaltysystems/{id}` | удаляет элемент. Без опций удаляется только сам элемент: `cascade` и `withPinnedItems` по умолчанию `false`; `profileId` и `securityToken` эндпоинт не принимает (`InvalidInput`). |
| `generateId` | — | Id элемента этого домена до `create` / загрузки файлов: клиентская генерация без запроса к API. |
| `generateSecurityToken` | `POST /api/v1/loyaltysystems/{torrowId}/generatesecuritytoken` | токен для внешней ссылки. **`participantType: Reader`** — обычная ссылка; **`Owner`** — ссылка управления. Получатель сохраняет через {@link saveToMindMap} с `securityToken` в теле. Сам по себе Offered не создаёт. |
| `generateSurveyId` | `GET /api/v1/idgenerator/Survey` | серверный Torrow ID опроса для `solutionData.surveyId` ({@link updateSolutionData}, {@link patchSolutionData}). Тип `Survey` клиент сгенерировать не может: кода типа нет в упаковке ID SDK. |
| `get` | `GET /api/v1/loyaltysystems/{id}` | карточка элемента. |
| `getByUniqueName` | `GET /api/v1/loyaltysystems/uniquename/{uniqueName}` | элемент по уникальному имени, в той же модели, что `get`. `profileId` принимают services и cases; у прочих доменов — `InvalidInput` (`UnsupportedOption`). |
| `getParticipantsCount` | `GET /api/v1/loyaltysystems/{torrowId}/participants/count` | Число участников элемента; фильтры — в `query`. |
| `getShortUrl` | `POST /api/v1/loyaltysystems/{torrowId}/shorturl` | короткая URL элемента (`string`), без смены participation. |
| `getStatistics` | `POST /api/v1/loyaltysystems/statistics` | статистика систем лояльности (чтение; POST несёт фильтр в теле). |
| `grantAccess` | `PUT /api/v1/loyaltysystems/{torrowId}/participation/grantaccess` | владелец принимает запрос доступа. **`Requested`** → **`Accepted`**. Body: `profileIds[]`. Не путать с {@link share}. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). Лимит элементов тарифа у владельца — тоже там (`name: "MAX_NUMBER_OF_PERSONAL_LINKS"`): метод не отказывает. |
| `list` | `GET /api/v1/loyaltysystems/personallist` | страница личного списка текущего пользователя: `items` (не больше `take`) и `hasMore` (на сервере есть строка с позиции `skip + take`). Следующая страница — `skip + take` своего запроса, пока `hasMore`. `take` — размер страницы, любое целое ≥ 0 (omit или `null` — 20); `skip` — смещение, целое ≥ 0 (omit или `null` — 0); прочие поля query уходят в каждом запросе без изменений. |
| `listGroups` | `GET /api/v1/loyaltysystems/{parentId}/group/list` | группы родителя, доступные для включения дочерних элементов. Сортировка — `ItemSortCondition` (OpenAPI этого эндпоинта, в отличие от `ItemViewSortCondition` прочих доменов). Членства элемента в группах (`.../{itemId}/groups`) у систем лояльности в OpenAPI нет. |
| `listParticipants` | `GET /api/v1/loyaltysystems/{torrowId}/participants` | список участников. Фильтры: **`participantStateList`** (`Offered` / `Requested` / `Accepted` / …), **`participantTypeList`**. Query-тип: {@link TorrowItemCoreFacadeTParticipantsQuery}. Флоу: `docs/guides/participation.md`. |
| `patch` | — | Изменяет выбранные настройки через полный GET и один CAS PUT; пропуск сохраняет поля. |
| `patchSolutionData` | — | Полный GET карточки → no-op либо один CAS PUT выбранных настроек с сохранением корректных соседей. |
| `patchTags` | — | Добавляет и удаляет теги одной записью: `GET` → `PUT .../tags` с проверкой прочитанной версии. Итог — текущие теги без `remove`, затем отсутствующие теги из `add` в порядке входа; уже имеющиеся при добавлении и отсутствующие при удалении игнорируются. Итог совпал с прочитанным (в том числе пустая правка) — запись не выполняется (`changed: false`). |
| `prepareAndUploadFiles` | — | Готовит аватар программы лояльности для `create` / `patch`: загружает новый файл и возвращает фрагмент `{ image? }`. Сам элемент не сохраняет. Набор — не больше одного файла, и он сам становится аватаром `image`: новый файл → `{ image: { id } }`; `[current.image]` → `{}`; пустой набор (`null` / `[]`) при `current.image` → `{ image: null }`, иначе `{}`. Формат файла не проверяется. `options.avatarTransform` (сжатие) получает новый файл до загрузки; загружается его результат. Аватар программы — это и аватар её карт (`loyaltyCards` метода нет): карта показывает картинку программы. Проверки до HTTP (`InvalidInput`): `entries === undefined`, больше одного файла, прикреплённый файл без `current` или не равный `current.image`. Файл, загруженный перед неудачным create, остаётся непривязанным. |
| `prepareFileUploadUrls` | — | То же, что `prepareAndUploadFiles`, но байты загружает клиент: метод получает presigned URL и возвращает `{ uploads, fragment, expiresAt }`. Новый файл задаётся описанием без байтов (`FileUploadDescriptor`: `fileName`, `contentType?`, `fileSize?`, `clientKey?`). Правила набора те же: один файл, `[current.image]` → без изменений, пустой набор при `current.image` → `image: null`. |
| `reject` | `PUT /api/v1/loyaltysystems/{torrowId}/participation/reject` | body: **`profileId`**. |
| `rejectOffer` | `PUT /api/v1/loyaltysystems/{torrowId}/participation/rejectoffer` | invitee отклоняет приглашение. **`Offered`** → **`Rejected`**. Body: **`profileId`**. В UI часто только Hide announcement без этого вызова. |
| `removeFromPersonalList` | `DELETE /api/v1/loyaltysystems/personallist/{id}` | убирает элемент из личного списка текущего пользователя; сам элемент не удаляется. |
| `removeTags` | — | Удаляет перечисленные теги; отсутствующие игнорируются, остальные теги не меняются. `GET` → `PUT .../tags` с проверкой прочитанной версии; нечего удалять — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (путь `tags[i]`). |
| `requestAccess` | `PUT /api/v1/loyaltysystems/{torrowId}/participation/requestaccess` | запрос доступа (не-владелец). Body: **`profileId`**. Новый участник → **`Requested`**; некоторые существующие состояния → **`Accepted`**. Проверять возвращённый participantState; после Accepted заново прочитать элемент и проверить полноту содержимого. Владелец своего item вызвать не может. Дальше: {@link grantAccess} / {@link declineAccess} / {@link revokeAccessRequest}. |
| `revokeAccessRequest` | `PUT /api/v1/loyaltysystems/{torrowId}/participation/revokerequest` | requester отменяет свой запрос. **`Requested`** → **`Revoked`**. |
| `revokeOffer` | `PUT /api/v1/loyaltysystems/{torrowId}/participation/revokeoffer` | владелец отзывает приглашение. **`Offered`** → **`Revoked`**. Body: `profileIds[]`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `saveToMindMap` | `PUT /api/v1/loyaltysystems/{torrowId}/savetomindmap` | сохранить в личный список / mind map. Это же **accept** приглашения (`Offered` → `Accepted`); отдельного `acceptOffer` нет. Также: open/link save без одобрения; save по **`securityToken`** (Reader / Owner link). Флоу: `docs/guides/participation.md`. Тот же маршрут кладёт элемент в личную структуру (`parentItemId`, `offlinable`, `userProfileId`); размещение существующего элемента без участия — `client.links.attach` (см. `docs/guides/relations.md`). |
| `searchLoyaltyCards` | `POST /api/v1/loyaltysystems/{torrowId}/loyaltycards` | страница поиска карт в программе (CRM) (**`SearchLoyaltyCardsReq`**: `text`, `filter`, `sort`, `distance`, `includeDeleted`, `take`/`skip`). `take` — размер страницы, любое целое ≥ 0 (omit или `null` — 20); `skip` — смещение, целое ≥ 0 (omit или `null` — 0). Следующая страница — `skip + take` своего запроса, пока `hasMore`. Запросы: страница `take < 30` — один запрос `take + 1` (по умолчанию `take: 21`; лишняя строка — признак `hasMore`, в `items` не входит); от 30 — последовательные запросы по ≤ 30 строк (сервер отдаёт не больше 30 за запрос), пустой ответ прекращает чтение. Остальные поля тела уходят в каждом запросе без изменений. |
| `sendLink` | `PUT /api/v1/loyaltysystems/{itemId}/sendlink` | in-app «вот ссылка» другому профилю. Announcement **`SendLinkOfItem`**. **Не** создаёт `Offered` и не меняет participation (не путать с {@link share}). |
| `setGroup` | `PUT /api/v1/loyaltysystems/{torrowId}/group/set` | Делает элемент группой: роли, которые могут включать в неё элементы, читать, искать и менять её элементы и подписчиков (`SetGroupItemReq`). |
| `share` | `PUT /api/v1/loyaltysystems/{torrowId}/participation/share` | владелец приглашает профили. Создаёт **`Offered`** (+ тип из body); invitee — announcement **`ShareItem`**. Принять = {@link saveToMindMap} (отдельного `acceptOffer` нет). Отозвать = {@link revokeOffer}. Флоу: `docs/guides/participation.md`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `unsetGroup` | `PUT /api/v1/loyaltysystems/{torrowId}/group/unset` | Снимает с элемента роль группы. |
| `update` | `PUT /api/v1/loyaltysystems/{body.id}` | numeratorInfo не обновляется и исключается из тела. `options.versionToCheck` включает проверку версии на сервере. |
| `updateAlias` | `PUT /api/v1/loyaltysystems/{itemId}/alias` | Задаёт личный псевдоним элемента текущего пользователя (`null` снимает). |
| `updateIntegrations` | `PUT /api/v1/loyaltysystems/{torrowId}/integrations` | Заменяет список интеграций элемента (`integrationIds` — id из `client.integrations`). |
| `updateLastUsageTime` | `PUT /api/v1/loyaltysystems/{itemId}/lastusagetime` | тело ISO date-time string. |
| `updateMasterInfo` | `PUT /api/v1/loyaltysystems/{torrowId}/masterinfo` | Задаёт мастер-элемент элемента и его версию (`masterItemId`, `masterItemVersion`). |
| `updateParticipationProfile` | `PUT /api/v1/loyaltysystems/{itemId}/participation/profile` | Меняет профиль, от имени которого текущий пользователь участвует в элементе. |
| `updateParticipationType` | `PUT /api/v1/loyaltysystems/{torrowId}/participation/{participantProfileId}/type` | Меняет тип участия (роль) участника `participantProfileId` в элементе: Owner, Manager, Participant, … |
| `updatePersonalListOrder` | `POST /api/v1/loyaltysystems/personallist/updateorder` | Меняет порядок элементов в личном списке текущего пользователя. |
| `updatePersonalSolutionData` | `PUT /api/v1/loyaltysystems/{itemId}/personalsolutiondata` | Заменяет личные настройки элемента текущего пользователя (например, `favoriteOrder`). |
| `updatePublicity` | `PUT /api/v1/loyaltysystems/{torrowId}/publicity` | только Personal, PublicWithRequest, PublicAvailable или Link. |
| `updateSolutionData` | — | Полная запись настроек карточки без внутреннего чтения; имена типов переводятся в wire-коды. |
| `updateTags` | `PUT /api/v1/loyaltysystems/{torrowId}/tags` | заменяет весь список тегов; `[]` очищает. |
| `updateTorrowAccountId` | `PUT /api/v1/loyaltysystems/{torrowId}/torrowaccount/id` | тело: JSON-string account id. |
| `updateUniqueName` | `PUT /api/v1/loyaltysystems/{itemId}/uniquename` | Задаёт уникальное имя элемента — короткий публичный адрес (`getByUniqueName` читает по нему). |

## client.loyalty.systems.storage

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `generateFileId` | — | Id нового файла (тип **File**) в шарде владельца, без запроса к API. Загружайте файл в puturl того элемента, к которому он будет прикреплён, и передавайте его id как `ownerTorrowId`. |
| `getImageInfo` | — | Полная карточка без аватара → null (1 GET); иначе FileInfo из image/info (2 GET). Требуется доступ к Full. |
| `getImagePutUrl` | `GET /api/v1/loyaltysystems/{itemId}/image/puturl` | presigned URL для загрузки аватара. |
| `getInitialSubscriptionImageInfo` | — | Изображение начальной подписки из одного GET Full-программы; null означает отсутствие. Основной аватар не участвует в выборе; url/refreshUrl не вызываются и не исправляются. |
| `uploadImage` | — | Загружает файл аватара: `image/puturl` + PUT байтов. Возвращает ссылку `{ id }` для `image` в create/patch. Сам элемент не меняется. Файл загружается в puturl элемента `itemId` (он может ещё не существовать — так загружают файл до create); прикрепить его можно только к этому элементу. Файл, не попавший в элемент (например, после неудачного create), остаётся непривязанным: SDK и сервер его не удаляют. Основной путь установки аватара — `prepareAndUploadFiles` фасада. Права на загрузку — как у {@link getImagePutUrl}: изменение существующего элемента или вход для ещё не созданного; без `Authorization` — `AuthenticationRequired`. |

## client.notes

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `addTags` | — | Добавляет теги, которых ещё нет: `GET` → `PUT .../tags` с проверкой прочитанной версии; остальные теги не меняются. Все теги уже есть — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (`BehaviorSettingsTag`, путь `tags[i]`); их меняет `updateBehaviorSettings`. |
| `clearReminders` | — | Удаляет все личные напоминания текущего пользователя на элементе — `updateReminders(itemId, [])`. |
| `create` | `POST /api/v1/notes` | публичность новой заметки задаётся в options, без неё отправляется `Personal`. Явное data:string обязательно, включая "". |
| `declineAccess` | `PUT /api/v1/notes/{torrowId}/participation/declineaccess` | владелец отклоняет запрос доступа. **`Requested`** → **`Declined`**. Body: `profileIds[]`; query **`userMessage`**. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `delete` | `DELETE /api/v1/notes/{id}` | удаляет элемент. Без опций удаляется только сам элемент: `cascade` и `withPinnedItems` по умолчанию `false`; `profileId` и `securityToken` эндпоинт не принимает (`InvalidInput`). |
| `editReminders` | — | Правит личные напоминания текущего пользователя на элементе одним вызовом: чтение элемента → `edit(builder)` над `personalInfo.personalReminders` (`add`, `update(rid, patch)`, `remove(rid)`, `clear`) → проверка `validatePersonalReminders` → одна запись `updateReminders`. Без изменений запись не выполняется (`changed: false`). |
| `generateId` | — | Id элемента этого домена до `create` / загрузки файлов: клиентская генерация без запроса к API. |
| `generateSecurityToken` | `POST /api/v1/notes/{torrowId}/generatesecuritytoken` | токен для внешней ссылки. **`participantType: Reader`** — обычная ссылка; **`Owner`** — ссылка управления. Получатель сохраняет через {@link saveToMindMap} с `securityToken` в теле. Сам по себе Offered не создаёт. |
| `generateSurveyId` | `GET /api/v1/idgenerator/Survey` | серверный Torrow ID опроса для `solutionData.surveyId` ({@link updateSolutionData}, {@link patchSolutionData}). Тип `Survey` клиент сгенерировать не может: кода типа нет в упаковке ID SDK. |
| `get` | `GET /api/v1/notes/{id}` | карточка элемента. |
| `getByUniqueName` | `GET /api/v1/notes/uniquename/{uniqueName}` | элемент по уникальному имени, в той же модели, что `get`. `profileId` принимают services и cases; у прочих доменов — `InvalidInput` (`UnsupportedOption`). |
| `getParticipantsAnonymousCount` | `GET /api/v1/notes/{torrowId}/participants/anonymous` | Число анонимных участников элемента. |
| `getParticipantsNonAnonymousCount` | `GET /api/v1/notes/{torrowId}/participants/nonanonymous` | Число участников элемента, видимых по профилю (не анонимных); фильтры — в `query`. |
| `getShortUrl` | `POST /api/v1/notes/{torrowId}/shorturl` | короткая URL элемента (`string`), без смены participation. |
| `grantAccess` | `PUT /api/v1/notes/{torrowId}/participation/grantaccess` | владелец принимает запрос доступа. **`Requested`** → **`Accepted`**. Body: `profileIds[]`. Не путать с {@link share}. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). Лимит элементов тарифа у владельца — тоже там (`name: "MAX_NUMBER_OF_PERSONAL_LINKS"`): метод не отказывает. |
| `list` | `GET /api/v1/notes/personallist` | страница личного списка текущего пользователя: `items` (не больше `take`) и `hasMore` (на сервере есть строка с позиции `skip + take`). Следующая страница — `skip + take` своего запроса, пока `hasMore`. `take` — размер страницы, любое целое ≥ 0 (omit или `null` — 20); `skip` — смещение, целое ≥ 0 (omit или `null` — 0); прочие поля query уходят в каждом запросе без изменений. |
| `listGroups` | `GET /api/v1/notes/{parentId}/group/list` | группы родителя, доступные для включения дочерних элементов; **не** члены группы (они — `client.search.*(…, { groupIds })`). Сортировка — `ItemViewSortCondition` (OpenAPI всех доменов полного фасада). |
| `listItemGroups` | `GET /api/v1/notes/{itemId}/groups` | **`GroupStatus[]`**: в каких группах состоит `itemId` **в контексте родителя** `parentId`. |
| `listParticipants` | `GET /api/v1/notes/{torrowId}/participants` | список участников. Фильтры: **`participantStateList`** (`Offered` / `Requested` / `Accepted` / …), **`participantTypeList`**. Query-тип: {@link TorrowItemCoreFacadeTParticipantsQuery}. Флоу: `docs/guides/participation.md`. |
| `listTags` | `GET /api/v1/notes/{torrowId}/tags` | Теги элемента со счётчиками использования; фильтр и страница — в `query`. |
| `patch` | — | Частично изменяет заметку через GET и максимум один CAS PUT; исходный текст не преобразуется. |
| `patchSolutionData` | — | Полный GET карточки → no-op либо один CAS PUT выбранных настроек с сохранением корректных соседей. |
| `patchTags` | — | Добавляет и удаляет теги одной записью: `GET` → `PUT .../tags` с проверкой прочитанной версии. Итог — текущие теги без `remove`, затем отсутствующие теги из `add` в порядке входа; уже имеющиеся при добавлении и отсутствующие при удалении игнорируются. Итог совпал с прочитанным (в том числе пустая правка) — запись не выполняется (`changed: false`). |
| `prepareAndUploadFiles` | — | Готовит вложения и аватар заметки для `create` / `patch`: загружает новые файлы и возвращает фрагмент `{ files, image? }`. Саму заметку не сохраняет. |
| `prepareFileUploadUrls` | — | То же, что `prepareAndUploadFiles`, но байты загружает клиент: метод получает presigned URL и возвращает `{ uploads, fragment, expiresAt }`. Новый файл задаётся описанием без байтов (`FileUploadDescriptor`: `fileName`, `contentType?`, `fileSize?`, `clientKey?`), свой аватар — `options.avatar`. Правила вложений `files` и аватара те же: картинка — по расширению имени, аватар — отдельная загрузка в `image/puturl` из тех же байтов первой новой картинки (тот же `entryIndex`) или копия прикреплённой картинки (`FileUploadUrlSourceKind.Copy`: скачать по `copyFrom.url` и загрузить). |
| `reject` | `PUT /api/v1/notes/{torrowId}/participation/reject` | body: **`profileId`**. |
| `rejectOffer` | `PUT /api/v1/notes/{torrowId}/participation/rejectoffer` | invitee отклоняет приглашение. **`Offered`** → **`Rejected`**. Body: **`profileId`**. В UI часто только Hide announcement без этого вызова. |
| `removeFromPersonalList` | `DELETE /api/v1/notes/personallist/{id}` | убирает элемент из личного списка текущего пользователя; сам элемент не удаляется. |
| `removeTags` | — | Удаляет перечисленные теги; отсутствующие игнорируются, остальные теги не меняются. `GET` → `PUT .../tags` с проверкой прочитанной версии; нечего удалять — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (путь `tags[i]`). |
| `requestAccess` | `PUT /api/v1/notes/{torrowId}/participation/requestaccess` | запрос доступа (не-владелец). Body: **`profileId`**. Новый участник → **`Requested`**; некоторые существующие состояния → **`Accepted`**. Проверять возвращённый participantState; после Accepted заново прочитать элемент и проверить полноту содержимого. Владелец своего item вызвать не может. Дальше: {@link grantAccess} / {@link declineAccess} / {@link revokeAccessRequest}. |
| `revokeAccessRequest` | `PUT /api/v1/notes/{torrowId}/participation/revokerequest` | requester отменяет свой запрос. **`Requested`** → **`Revoked`**. |
| `revokeOffer` | `PUT /api/v1/notes/{torrowId}/participation/revokeoffer` | владелец отзывает приглашение. **`Offered`** → **`Revoked`**. Body: `profileIds[]`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `saveToMindMap` | `PUT /api/v1/notes/{torrowId}/savetomindmap` | сохранить в личный список / mind map. Это же **accept** приглашения (`Offered` → `Accepted`); отдельного `acceptOffer` нет. Также: open/link save без одобрения; save по **`securityToken`** (Reader / Owner link). Флоу: `docs/guides/participation.md`. Тот же маршрут кладёт элемент в личную структуру (`parentItemId`, `offlinable`, `userProfileId`); размещение существующего элемента без участия — `client.links.attach` (см. `docs/guides/relations.md`). |
| `sendLink` | `PUT /api/v1/notes/{itemId}/sendlink` | in-app «вот ссылка» другому профилю. Announcement **`SendLinkOfItem`**. **Не** создаёт `Offered` и не меняет participation (не путать с {@link share}). |
| `setGroup` | `PUT /api/v1/notes/{torrowId}/group/set` | Делает элемент группой: роли, которые могут включать в неё элементы, читать, искать и менять её элементы и подписчиков (`SetGroupItemReq`). |
| `share` | `PUT /api/v1/notes/{torrowId}/participation/share` | владелец приглашает профили. Создаёт **`Offered`** (+ тип из body); invitee — announcement **`ShareItem`**. Принять = {@link saveToMindMap} (отдельного `acceptOffer` нет). Отозвать = {@link revokeOffer}. Флоу: `docs/guides/participation.md`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `unsetGroup` | `PUT /api/v1/notes/{torrowId}/group/unset` | Снимает с элемента роль группы. |
| `update` | `PUT /api/v1/notes/{body.id}` | публичность меняется только через `updatePublicity`. Явное data:string обязательно, "" отправляется буквально. `options.versionToCheck` включает проверку версии на сервере. |
| `updateAccounts` | `PUT /api/v1/notes/{torrowId}/updateaccounts` | Привязывает к элементу и отвязывает от него учётные записи (`accountId`, `include`); ответ — что включено и исключено. |
| `updateAlias` | `PUT /api/v1/notes/{itemId}/alias` | Задаёт личный псевдоним элемента текущего пользователя (`null` снимает). |
| `updateFeedbackOptions` | `PUT /api/v1/notes/{torrowId}/feedbacks/options` | Задаёт вид отзывов элемента (`feedbackType`): какие оценки и сообщения отзывов принимаются. |
| `updateIntegrations` | `PUT /api/v1/notes/{torrowId}/integrations` | Заменяет список интеграций элемента (`integrationIds` — id из `client.integrations`). |
| `updateLastUsageTime` | `PUT /api/v1/notes/{itemId}/lastusagetime` | тело ISO date-time string. |
| `updateMasterInfo` | `PUT /api/v1/notes/{torrowId}/masterinfo` | Задаёт мастер-элемент элемента и его версию (`masterItemId`, `masterItemVersion`). |
| `updateNotificationWayList` | `PUT /api/v1/notes/{itemId}/notificationwaylist` | Заменяет способы доставки уведомлений текущего пользователя по элементу. |
| `updateOfflinable` | `PUT /api/v1/notes/{itemId}/offlinable` | Включает или выключает доступность элемента офлайн для текущего пользователя. |
| `updateParticipationProfile` | `PUT /api/v1/notes/{itemId}/participation/profile` | Меняет профиль, от имени которого текущий пользователь участвует в элементе. |
| `updateParticipationType` | `PUT /api/v1/notes/{torrowId}/participation/{participantProfileId}/type` | Меняет тип участия (роль) участника `participantProfileId` в элементе: Owner, Manager, Participant, … |
| `updatePersonalListOrder` | `POST /api/v1/notes/personallist/updateorder` | Меняет порядок элементов в личном списке текущего пользователя. |
| `updatePersonalSolutionData` | `PUT /api/v1/notes/{itemId}/personalsolutiondata` | Заменяет личные настройки элемента текущего пользователя (например, `favoriteOrder`). |
| `updatePublicity` | `PUT /api/v1/notes/{torrowId}/publicity` | только Personal, PublicWithRequest, PublicAvailable или Link. |
| `updateReminders` | `PUT /api/v1/notes/{itemId}/reminders` | заменяет весь список личных напоминаний текущего пользователя на элементе; `[]` очищает. Ответ — `ObjectInfo` личной связи пользователя с элементом, не самого элемента. |
| `updateSolutionData` | — | Полная запись настроек карточки без внутреннего чтения; имена типов переводятся в wire-коды. |
| `updateTags` | `PUT /api/v1/notes/{torrowId}/tags` | заменяет весь список тегов; `[]` очищает. |
| `updateTorrowAccountId` | `PUT /api/v1/notes/{torrowId}/torrowaccount/id` | тело: JSON-string account id. |
| `updateUniqueName` | `PUT /api/v1/notes/{itemId}/uniquename` | Задаёт уникальное имя элемента — короткий публичный адрес (`getByUniqueName` читает по нему). |

## client.notes.storage

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `generateFileId` | — | Id нового файла (тип **File**) в шарде владельца, без запроса к API. Загружайте файл в puturl того элемента, к которому он будет прикреплён, и передавайте его id как `ownerTorrowId`. |
| `getFileInfo` | — | Читает полную заметку и метаданные выбранного вложения: один GET при отсутствии связи, два при наличии. |
| `getFilePutUrl` | `GET /api/v1/notes/{itemId}/file/puturl` | presigned URL для загрузки вложения (`files[]`). |
| `getImageInfo` | — | Полная карточка без аватара → null (1 GET); иначе FileInfo из image/info (2 GET). Требуется доступ к Full. |
| `getImagePutUrl` | `GET /api/v1/notes/{itemId}/image/puturl` | presigned URL для загрузки аватара. |
| `uploadFile` | — | Загружает вложение заметки: `file/puturl` + PUT байтов. Возвращает `{ id }` для `files[]` в create/patch. Правила id файла и непривязанных файлов — как у {@link uploadImage}. |
| `uploadImage` | — | Загружает файл аватара: `image/puturl` + PUT байтов. Возвращает ссылку `{ id }` для `image` в create/patch. Сам элемент не меняется. Файл загружается в puturl элемента `itemId` (он может ещё не существовать — так загружают файл до create); прикрепить его можно только к этому элементу. Файл, не попавший в элемент (например, после неудачного create), остаётся непривязанным: SDK и сервер его не удаляют. Основной путь установки аватара — `prepareAndUploadFiles` фасада. Права на загрузку — как у {@link getImagePutUrl}: изменение существующего элемента или вход для ещё не созданного; без `Authorization` — `AuthenticationRequired`. |

## client.raw

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `delete` | — | `DELETE` по шаблону пути OpenAPI. |
| `get` | — | `GET` по шаблону пути OpenAPI. |
| `patch` | — | `PATCH` по шаблону пути OpenAPI. |
| `post` | — | `POST` по шаблону пути OpenAPI. |
| `put` | — | `PUT` по шаблону пути OpenAPI. |

## client.reference.blockReasons

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `create` | `POST /api/v1/blockreason` | создать; ответ: числовой id. |
| `delete` | `DELETE /api/v1/blockreason/{id}` | ответ: число (код/количество по контракту API). |
| `get` | `GET /api/v1/blockreason/{id}` | Причина блокировки по id (справочник для `admin.block`). |
| `list` | `GET /api/v1/blockreason/all` | Справочник причин блокировки элементов. |

## client.reference.thesaurus

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `listHobbies` | `GET /api/v1/thesaurus/hobbies` | Справочник увлечений для профиля; поиск — в `query`. |
| `listPlaces` | `GET /api/v1/thesaurus/places` | Справочник мест (городов); поиск — в `query`. |

## client.reports

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `generate` | `POST /api/v1/reports` | опционально **`profileId`** в query (как в Swagger). |
| `generateForProfile` | `POST /api/v1/reports/{profileId}` | Формирует отчёт от имени профиля `profileId`; параметры отчёта и доставка — в теле. |

## client.resources

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `addTags` | — | Добавляет теги, которых ещё нет: `GET` → `PUT .../tags` с проверкой прочитанной версии; остальные теги не меняются. Все теги уже есть — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (`BehaviorSettingsTag`, путь `tags[i]`); их меняет `updateBehaviorSettings`. |
| `clearReminders` | — | Удаляет все личные напоминания текущего пользователя на элементе — `updateReminders(itemId, [])`. |
| `create` | — | Создаёт ресурс (`POST /api/v1/resources`); заданные `behaviorSettings` сохраняются второй записью. |
| `declineAccess` | `PUT /api/v1/resources/{torrowId}/participation/declineaccess` | владелец отклоняет запрос доступа. **`Requested`** → **`Declined`**. Body: `profileIds[]`; query **`userMessage`**. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `delete` | `DELETE /api/v1/resources/{id}` | удаляет элемент. Без опций удаляется только сам элемент: `cascade` и `withPinnedItems` по умолчанию `false`; `profileId` и `securityToken` эндпоинт не принимает (`InvalidInput`). |
| `editReminders` | — | Правит личные напоминания текущего пользователя на элементе одним вызовом: чтение элемента → `edit(builder)` над `personalInfo.personalReminders` (`add`, `update(rid, patch)`, `remove(rid)`, `clear`) → проверка `validatePersonalReminders` → одна запись `updateReminders`. Без изменений запись не выполняется (`changed: false`). |
| `generateId` | — | Id элемента этого домена до `create` / загрузки файлов: клиентская генерация без запроса к API. |
| `generateSecurityToken` | `POST /api/v1/resources/{torrowId}/generatesecuritytoken` | токен для внешней ссылки. **`participantType: Reader`** — обычная ссылка; **`Owner`** — ссылка управления. Получатель сохраняет через {@link saveToMindMap} с `securityToken` в теле. Сам по себе Offered не создаёт. |
| `generateSurveyId` | `GET /api/v1/idgenerator/Survey` | серверный Torrow ID опроса для `solutionData.surveyId` ({@link updateSolutionData}, {@link patchSolutionData}). Тип `Survey` клиент сгенерировать не может: кода типа нет в упаковке ID SDK. |
| `get` | `GET /api/v1/resources/{id}` | карточка элемента. |
| `getBehaviorSettings` | — | Читает настройки поведения ресурса (теги `<sec>:MarginTime`, `<n>:lockId`) одним GET вместе с версией ресурса. |
| `getByUniqueName` | `GET /api/v1/resources/uniquename/{uniqueName}` | элемент по уникальному имени, в той же модели, что `get`. `profileId` принимают services и cases; у прочих доменов — `InvalidInput` (`UnsupportedOption`). |
| `getParticipantsAnonymousCount` | `GET /api/v1/resources/{torrowId}/participants/anonymous` | Число анонимных участников элемента. |
| `getParticipantsNonAnonymousCount` | `GET /api/v1/resources/{torrowId}/participants/nonanonymous` | Число участников элемента, видимых по профилю (не анонимных); фильтры — в `query`. |
| `getShortUrl` | `POST /api/v1/resources/{torrowId}/shorturl` | короткая URL элемента (`string`), без смены participation. |
| `getTimetable` | — | Расписание заказов, привязанных к **ресурсу** — `PUT /api/v1/resources/{id}/timetable`. Возвращает исходные строки сервера. Повторы разворачивает отдельный `expandRecurringTimetableCases` после загрузки нужных страниц; права проверяет сервер. |
| `getTimetableStatistics` | `POST /api/v1/resources/timetable/statistics` | Статистика расписания (число событий по периодам) для элементов и периода из тела запроса. |
| `getWorkload` | — | Полосы занятости ресурса — `GET /api/v1/resources/{id}/workload`. |
| `grantAccess` | `PUT /api/v1/resources/{torrowId}/participation/grantaccess` | владелец принимает запрос доступа. **`Requested`** → **`Accepted`**. Body: `profileIds[]`. Не путать с {@link share}. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). Лимит элементов тарифа у владельца — тоже там (`name: "MAX_NUMBER_OF_PERSONAL_LINKS"`): метод не отказывает. |
| `list` | `GET /api/v1/resources/personallist` | страница личного списка текущего пользователя: `items` (не больше `take`) и `hasMore` (на сервере есть строка с позиции `skip + take`). Следующая страница — `skip + take` своего запроса, пока `hasMore`. `take` — размер страницы, любое целое ≥ 0 (omit или `null` — 20); `skip` — смещение, целое ≥ 0 (omit или `null` — 0); прочие поля query уходят в каждом запросе без изменений. |
| `listGroups` | `GET /api/v1/resources/{parentId}/group/list` | группы родителя, доступные для включения дочерних элементов; **не** члены группы (они — `client.search.*(…, { groupIds })`). Сортировка — `ItemViewSortCondition` (OpenAPI всех доменов полного фасада). |
| `listItemGroups` | `GET /api/v1/resources/{itemId}/groups` | **`GroupStatus[]`**: в каких группах состоит `itemId` **в контексте родителя** `parentId`. |
| `listParticipants` | `GET /api/v1/resources/{torrowId}/participants` | список участников. Фильтры: **`participantStateList`** (`Offered` / `Requested` / `Accepted` / …), **`participantTypeList`**. Query-тип: {@link TorrowItemCoreFacadeTParticipantsQuery}. Флоу: `docs/guides/participation.md`. |
| `listTags` | `GET /api/v1/resources/{torrowId}/tags` | Теги элемента со счётчиками использования; фильтр и страница — в `query`. |
| `patch` | — | Частично изменяет ресурс: полный GET и максимум один CAS PUT, без автоматического readback/retry. |
| `patchBehaviorSettings` | — | Частичное изменение настроек поведения ресурса: заменяются только переданные поля (`undefined` очищает поле), остальные сохраняются. Алгоритм и ошибки (`InvalidInput`, `VersionConflict`, `AccessDenied`, `InsufficientData`) — как у {@link ResourcesFacade.updateBehaviorSettings}. |
| `patchSolutionData` | — | Полный GET карточки → no-op либо один CAS PUT выбранных настроек с сохранением корректных соседей. |
| `patchTags` | — | Добавляет и удаляет теги одной записью: `GET` → `PUT .../tags` с проверкой прочитанной версии. Итог — текущие теги без `remove`, затем отсутствующие теги из `add` в порядке входа; уже имеющиеся при добавлении и отсутствующие при удалении игнорируются. Итог совпал с прочитанным (в том числе пустая правка) — запись не выполняется (`changed: false`). |
| `pickOrder` | `POST /api/v1/resources/{id}/pickorder` | Назначает ресурсу заказ, подходящий под фильтр свойств бронирования (`bookingPropertiesFilter`). |
| `prepareAndUploadFiles` | — | Готовит аватар элемента для `create` / `patch`: загружает новый файл и возвращает фрагмент `{ image? }`. Сам элемент не сохраняет. Набор — не больше одного файла, и он сам становится аватаром `image`: новый файл → `{ image: { id } }`; `[current.image]` → `{}`; пустой набор (`null` / `[]`) при `current.image` → `{ image: null }`, иначе `{}`. Формат файла не проверяется. `options.avatarTransform` (сжатие) получает новый файл до загрузки; загружается его результат. Иконка-пресет контекста: `{ body: buildContextIconSvgBytes(...), fileName: "{preset}.svg" }`. Проверки до HTTP (`InvalidInput`): `entries === undefined`, больше одного файла, прикреплённый файл без `current` или не равный `current.image`. Файл, загруженный перед неудачным create, остаётся непривязанным. |
| `prepareFileUploadUrls` | — | То же, что `prepareAndUploadFiles`, но байты загружает клиент: метод получает presigned URL и возвращает `{ uploads, fragment, expiresAt }`. Новый файл задаётся описанием без байтов (`FileUploadDescriptor`: `fileName`, `contentType?`, `fileSize?`, `clientKey?`). Правила набора те же: один файл, `[current.image]` → без изменений, пустой набор при `current.image` → `image: null`. |
| `reject` | `PUT /api/v1/resources/{torrowId}/participation/reject` | body: **`profileId`**. |
| `rejectOffer` | `PUT /api/v1/resources/{torrowId}/participation/rejectoffer` | invitee отклоняет приглашение. **`Offered`** → **`Rejected`**. Body: **`profileId`**. В UI часто только Hide announcement без этого вызова. |
| `removeFromPersonalList` | `DELETE /api/v1/resources/personallist/{id}` | убирает элемент из личного списка текущего пользователя; сам элемент не удаляется. |
| `removeServiceLink` | — | Удаляет одну связь, если после неё остаётся непустой подтверждённый список. |
| `removeTags` | — | Удаляет перечисленные теги; отсутствующие игнорируются, остальные теги не меняются. `GET` → `PUT .../tags` с проверкой прочитанной версии; нечего удалять — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (путь `tags[i]`). |
| `requestAccess` | `PUT /api/v1/resources/{torrowId}/participation/requestaccess` | запрос доступа (не-владелец). Body: **`profileId`**. Новый участник → **`Requested`**; некоторые существующие состояния → **`Accepted`**. Проверять возвращённый participantState; после Accepted заново прочитать элемент и проверить полноту содержимого. Владелец своего item вызвать не может. Дальше: {@link grantAccess} / {@link declineAccess} / {@link revokeAccessRequest}. |
| `returnOrder` | `POST /api/v1/resources/{id}/returnorder` | Снимает с ресурса назначенный ему заказ (обратное к `pickOrder`). |
| `revokeAccessRequest` | `PUT /api/v1/resources/{torrowId}/participation/revokerequest` | requester отменяет свой запрос. **`Requested`** → **`Revoked`**. |
| `revokeOffer` | `PUT /api/v1/resources/{torrowId}/participation/revokeoffer` | владелец отзывает приглашение. **`Offered`** → **`Revoked`**. Body: `profileIds[]`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `saveToMindMap` | `PUT /api/v1/resources/{torrowId}/savetomindmap` | сохранить в личный список / mind map. Это же **accept** приглашения (`Offered` → `Accepted`); отдельного `acceptOffer` нет. Также: open/link save без одобрения; save по **`securityToken`** (Reader / Owner link). Флоу: `docs/guides/participation.md`. Тот же маршрут кладёт элемент в личную структуру (`parentItemId`, `offlinable`, `userProfileId`); размещение существующего элемента без участия — `client.links.attach` (см. `docs/guides/relations.md`). |
| `sendLink` | `PUT /api/v1/resources/{itemId}/sendlink` | in-app «вот ссылка» другому профилю. Announcement **`SendLinkOfItem`**. **Не** создаёт `Offered` и не меняет participation (не путать с {@link share}). |
| `setGroup` | `PUT /api/v1/resources/{torrowId}/group/set` | Делает элемент группой: роли, которые могут включать в неё элементы, читать, искать и менять её элементы и подписчиков (`SetGroupItemReq`). |
| `share` | `PUT /api/v1/resources/{torrowId}/participation/share` | владелец приглашает профили. Создаёт **`Offered`** (+ тип из body); invitee — announcement **`ShareItem`**. Принять = {@link saveToMindMap} (отдельного `acceptOffer` нет). Отозвать = {@link revokeOffer}. Флоу: `docs/guides/participation.md`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `unsetGroup` | `PUT /api/v1/resources/{torrowId}/group/unset` | Снимает с элемента роль группы. |
| `update` | — | Полностью обновляет ресурс (`PUT /api/v1/resources/{body.id}`); заданные `behaviorSettings` сохраняются второй записью. |
| `updateAccounts` | `PUT /api/v1/resources/{torrowId}/updateaccounts` | Привязывает к элементу и отвязывает от него учётные записи (`accountId`, `include`); ответ — что включено и исключено. |
| `updateAlias` | `PUT /api/v1/resources/{itemId}/alias` | Задаёт личный псевдоним элемента текущего пользователя (`null` снимает). |
| `updateBehaviorSettings` | — | Полностью заменяет настройки поведения ресурса: пропущенные поля очищаются, обычные теги сохраняются. |
| `updateFeedbackOptions` | `PUT /api/v1/resources/{torrowId}/feedbacks/options` | Задаёт вид отзывов элемента (`feedbackType`): какие оценки и сообщения отзывов принимаются. |
| `updateIntegrations` | `PUT /api/v1/resources/{torrowId}/integrations` | Заменяет список интеграций элемента (`integrationIds` — id из `client.integrations`). |
| `updateLastUsageTime` | `PUT /api/v1/resources/{itemId}/lastusagetime` | тело ISO date-time string. |
| `updateMasterInfo` | `PUT /api/v1/resources/{torrowId}/masterinfo` | Задаёт мастер-элемент элемента и его версию (`masterItemId`, `masterItemVersion`). |
| `updateNotificationWayList` | `PUT /api/v1/resources/{itemId}/notificationwaylist` | Заменяет способы доставки уведомлений текущего пользователя по элементу. |
| `updateOfflinable` | `PUT /api/v1/resources/{itemId}/offlinable` | Включает или выключает доступность элемента офлайн для текущего пользователя. |
| `updateParticipationProfile` | `PUT /api/v1/resources/{itemId}/participation/profile` | Меняет профиль, от имени которого текущий пользователь участвует в элементе. |
| `updateParticipationType` | `PUT /api/v1/resources/{torrowId}/participation/{participantProfileId}/type` | Меняет тип участия (роль) участника `participantProfileId` в элементе: Owner, Manager, Participant, … |
| `updatePersonalListOrder` | `POST /api/v1/resources/personallist/updateorder` | Меняет порядок элементов в личном списке текущего пользователя. |
| `updatePersonalSolutionData` | `PUT /api/v1/resources/{itemId}/personalsolutiondata` | Заменяет личные настройки элемента текущего пользователя (например, `favoriteOrder`). |
| `updatePublicity` | `PUT /api/v1/resources/{torrowId}/publicity` | только Personal, PublicWithRequest, PublicAvailable или Link. |
| `updateReminders` | `PUT /api/v1/resources/{itemId}/reminders` | заменяет весь список личных напоминаний текущего пользователя на элементе; `[]` очищает. Ответ — `ObjectInfo` личной связи пользователя с элементом, не самого элемента. |
| `updateSolutionData` | — | Полная запись настроек карточки без внутреннего чтения; имена типов переводятся в wire-коды. |
| `updateTags` | `PUT /api/v1/resources/{torrowId}/tags` | заменяет весь список тегов; `[]` очищает. |
| `updateTorrowAccountId` | `PUT /api/v1/resources/{torrowId}/torrowaccount/id` | тело: JSON-string account id. |
| `updateUniqueName` | `PUT /api/v1/resources/{itemId}/uniquename` | Задаёт уникальное имя элемента — короткий публичный адрес (`getByUniqueName` читает по нему). |
| `upsertServiceLink` | — | Адресно добавляет или изменяет одну связь ресурса с группой услуги, сохраняя остальные связи. |

## client.resources.storage

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `generateFileId` | — | Id нового файла (тип **File**) в шарде владельца, без запроса к API. Загружайте файл в puturl того элемента, к которому он будет прикреплён, и передавайте его id как `ownerTorrowId`. |
| `getImageInfo` | — | Полная карточка без аватара → null (1 GET); иначе FileInfo из image/info (2 GET). Требуется доступ к Full. |
| `getImagePutUrl` | `GET /api/v1/resources/{itemId}/image/puturl` | presigned URL для загрузки аватара. |
| `uploadImage` | — | Загружает файл аватара: `image/puturl` + PUT байтов. Возвращает ссылку `{ id }` для `image` в create/patch. Сам элемент не меняется. Файл загружается в puturl элемента `itemId` (он может ещё не существовать — так загружают файл до create); прикрепить его можно только к этому элементу. Файл, не попавший в элемент (например, после неудачного create), остаётся непривязанным: SDK и сервер его не удаляют. Основной путь установки аватара — `prepareAndUploadFiles` фасада. Права на загрузку — как у {@link getImagePutUrl}: изменение существующего элемента или вход для ещё не созданного; без `Authorization` — `AuthenticationRequired`. |

## client.search

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `advisedItems` | `GET /api/v1/search/adviseditems` | `NearLocation` (гео) / `Recommendation`. |
| `calendars` | `GET /api/v1/search/calendars` | страница текстового поиска календарей: `items` и `hasMore`; запросы и общие правила страницы — в JSDoc класса. **`groupIds`**: ограничить выдачу членами указанных групп («поиск в группе» приложения Torrow). Канонический способ получить элементы группы; не путать с `calendars.listGroups` (`GET …/group/list` — группы родителя, доступные для включения дочерних). После `groups.include` индекс асинхронный — в примерах нужна пауза перед вызовом. |
| `cases` | `GET /api/v1/search/cases` | страница текстового поиска дел/событий: `items` и `hasMore`; запросы и общие правила страницы — в JSDoc класса. **`groupIds`**: ограничить выдачу членами указанных групп («поиск в группе» приложения Torrow). Канонический способ получить элементы группы; не путать с `cases.listGroups` (`GET …/group/list` — группы родителя, доступные для включения дочерних). После `groups.include` индекс асинхронный — в примерах нужна пауза перед вызовом. |
| `contacts` | `GET /api/v1/search/contacts` | страница текстового поиска контактов: `items` (не больше `take`) и `hasMore` (на сервере есть строка с позиции `skip + take`). Общие правила страницы — в JSDoc класса. Индексируются только **`PublicAvailable`** / **`PublicWithRequest`** (см. class JSDoc). **`groupIds`**: ограничить выдачу членами указанных групп («поиск в группе» приложения Torrow). Канонический способ получить элементы группы; не путать с `contacts.listGroups` (`GET …/group/list` — группы родителя, доступные для включения дочерних). После `includeToGroups` / смены publicity индекс асинхронный — в примерах нужна пауза перед вызовом. Доп. фильтр: **`usersOnly`** (`ContactSearchQuery`). |
| `notes` | `GET /api/v1/search/notes` | страница текстового поиска заметок: `items` и `hasMore`; запросы и общие правила страницы — в JSDoc класса. **`groupIds`**: ограничить выдачу членами указанных групп (так устроен «поиск в группе» приложения Torrow). Это канонический способ получить элементы группы; не путать с `notes.listGroups` (`GET …/group/list` — группы родителя, доступные для включения дочерних). После `groups.include` индекс асинхронный — в примерах нужна пауза перед вызовом. |
| `resolveShortUrl` | `GET /api/v1/u/{shortUrl}/full` | полный URL, на который указывает короткая ссылка (код — последний сегмент `…/u/{code}`). Короткую ссылку элемента выпускает `getShortUrl` item-фасада. |
| `resolveUniqueName` | `GET /api/v1/item/uniquename/{uniqueName}` | по уникальному имени элемента любого домена; ответ — строка сервера (обычно ID или URL элемента). Если домен известен, карточку сразу даёт `getByUniqueName` item-фасада. |
| `resources` | `GET /api/v1/search/resources` | страница текстового поиска ресурсов: `items` и `hasMore`; запросы и общие правила страницы — в JSDoc класса. **`groupIds`**: ограничить выдачу членами указанных групп («поиск в группе» приложения Torrow). Канонический способ получить элементы группы; не путать с `resources.listGroups` (`GET …/group/list` — группы родителя, доступные для включения дочерних). После `groups.include` индекс асинхронный — в примерах нужна пауза перед вызовом. |
| `services` | `GET /api/v1/search/services` | страница текстового поиска услуг: `items` и `hasMore`; запросы и общие правила страницы — в JSDoc класса. **`groupIds`**: ограничить выдачу членами указанных групп («поиск в группе» приложения Torrow). Канонический способ получить элементы группы; не путать с `services.listGroups` (`GET …/group/list` — группы родителя, доступные для включения дочерних). После `groups.include` индекс асинхронный — в примерах нужна пауза перед вызовом. |

## client.services

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `addTags` | — | Добавляет теги, которых ещё нет: `GET` → `PUT .../tags` с проверкой прочитанной версии; остальные теги не меняются. Все теги уже есть — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (`BehaviorSettingsTag`, путь `tags[i]`); их меняет `updateBehaviorSettings`. |
| `changeOrderService` | — | Меняет услугу заказа `body.caseId` на услугу `serviceId` — `PUT /api/v1/services/{serviceId}/changeorderservice`. |
| `clearReminders` | — | Удаляет все личные напоминания текущего пользователя на элементе — `updateReminders(itemId, [])`. |
| `create` | — | Создаёт услугу (`POST /api/v1/services`); заданные `behaviorSettings` сохраняются второй записью. |
| `createOrder` | — | Создаёт заказ на услугу — `POST /api/v1/services/{serviceId}/order` — без проверок мастера записи (`bookings`). |
| `createSession` | `POST /api/v1/services/{serviceId}/session` | создать сессию записи (тело `CaseItem`). |
| `declineAccess` | `PUT /api/v1/services/{torrowId}/participation/declineaccess` | владелец отклоняет запрос доступа. **`Requested`** → **`Declined`**. Body: `profileIds[]`; query **`userMessage`**. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `delete` | `DELETE /api/v1/services/{id}` | удаляет элемент. Без опций удаляется только сам элемент: `cascade` и `withPinnedItems` по умолчанию `false`; `profileId` и `securityToken` эндпоинт не принимает (`InvalidInput`). |
| `editCaseActions` | — | Правит действия заказа (`caseActionList`) созданной услуги: один GET → правки `edits` по порядку к прочитанному списку (как `applyCaseActionEdits`) → проверка → максимум один CAS PUT всей услуги, без retry и readback. |
| `editReminders` | — | Правит личные напоминания текущего пользователя на элементе одним вызовом: чтение элемента → `edit(builder)` над `personalInfo.personalReminders` (`add`, `update(rid, patch)`, `remove(rid)`, `clear`) → проверка `validatePersonalReminders` → одна запись `updateReminders`. Без изменений запись не выполняется (`changed: false`). |
| `generateId` | — | Id элемента этого домена до `create` / загрузки файлов: клиентская генерация без запроса к API. |
| `generateSecurityToken` | `POST /api/v1/services/{torrowId}/generatesecuritytoken` | токен для внешней ссылки. **`participantType: Reader`** — обычная ссылка; **`Owner`** — ссылка управления. Получатель сохраняет через {@link saveToMindMap} с `securityToken` в теле. Сам по себе Offered не создаёт. |
| `generateSurveyId` | `GET /api/v1/idgenerator/Survey` | серверный Torrow ID опроса для `solutionData.surveyId` ({@link updateSolutionData}, {@link patchSolutionData}). Тип `Survey` клиент сгенерировать не может: кода типа нет в упаковке ID SDK. |
| `get` | `GET /api/v1/services/{id}` | карточка элемента. |
| `getBehaviorSettings` | — | Читает настройки поведения услуги (теги `…:OrderName`, `…:timezone`, …) одним GET вместе с версией услуги. |
| `getByUniqueName` | `GET /api/v1/services/uniquename/{uniqueName}` | элемент по уникальному имени, в той же модели, что `get`. `profileId` принимают services и cases; у прочих доменов — `InvalidInput` (`UnsupportedOption`). |
| `getCheckInSchedule` | — | Рассчитывает доступность записи на услугу — `POST /api/v1/services/{id}/checkinschedule`. |
| `getParticipantsAnonymousCount` | `GET /api/v1/services/{torrowId}/participants/anonymous` | Число анонимных участников элемента. |
| `getParticipantsNonAnonymousCount` | `GET /api/v1/services/{torrowId}/participants/nonanonymous` | Число участников элемента, видимых по профилю (не анонимных); фильтры — в `query`. |
| `getReCheckInSchedule` | — | Пересчёт расписания чекина — `PUT /api/v1/services/{id}/recheckinschedule`. |
| `getServiceResources` | — | Доступные ресурсы группы для шага «Ресурс» — `POST /api/v1/services/{serviceId}/resources`. |
| `getServiceResourcesWithDetalization` | — | Ресурсы с детализацией (в т.ч. гарантированные количества) — `POST .../resourceswithdetalization`. Удобно для виджетов с лимитами мест / «осталось N». |
| `getShortUrl` | `POST /api/v1/services/{torrowId}/shorturl` | короткая URL элемента (`string`), без смены participation. |
| `getTimetable` | — | События/заказы и занятость услуги — `PUT /api/v1/services/{serviceId}/timetable`. Не вычисляет свободные слоты записи: для них используй `getCheckInSchedule` с `type: CheckInScheduleType.FreeTimeSlots`. Возвращает исходные `TimetableCase[]`; серверный `take/skip` не считает виртуальные появления. После чтения нужных страниц вызови `expandRecurringTimetableCases` явно; доступ проверяет сервер. |
| `getTimetableStatistics` | — | Агрегаты по расписанию услуги — `POST /api/v1/services/timetable/statistics`. |
| `getWorkloadInfo` | — | Нагрузка и расписание по ресурсам услуги — `PUT /api/v1/services/workloadinfo`; данные экрана заказов по ресурсам в приложении Torrow. |
| `grantAccess` | `PUT /api/v1/services/{torrowId}/participation/grantaccess` | владелец принимает запрос доступа. **`Requested`** → **`Accepted`**. Body: `profileIds[]`. Не путать с {@link share}. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). Лимит элементов тарифа у владельца — тоже там (`name: "MAX_NUMBER_OF_PERSONAL_LINKS"`): метод не отказывает. |
| `list` | `GET /api/v1/services/personallist` | страница личного списка текущего пользователя: `items` (не больше `take`) и `hasMore` (на сервере есть строка с позиции `skip + take`). Следующая страница — `skip + take` своего запроса, пока `hasMore`. `take` — размер страницы, любое целое ≥ 0 (omit или `null` — 20); `skip` — смещение, целое ≥ 0 (omit или `null` — 0); прочие поля query уходят в каждом запросе без изменений. |
| `listGroups` | `GET /api/v1/services/{parentId}/group/list` | группы родителя, доступные для включения дочерних элементов; **не** члены группы (они — `client.search.*(…, { groupIds })`). Сортировка — `ItemViewSortCondition` (OpenAPI всех доменов полного фасада). |
| `listItemGroups` | `GET /api/v1/services/{itemId}/groups` | **`GroupStatus[]`**: в каких группах состоит `itemId` **в контексте родителя** `parentId`. |
| `listParticipants` | `GET /api/v1/services/{torrowId}/participants` | список участников. Фильтры: **`participantStateList`** (`Offered` / `Requested` / `Accepted` / …), **`participantTypeList`**. Query-тип: {@link TorrowItemCoreFacadeTParticipantsQuery}. Флоу: `docs/guides/participation.md`. |
| `listTags` | `GET /api/v1/services/{torrowId}/tags` | Теги элемента со счётчиками использования; фильтр и страница — в `query`. |
| `patch` | — | Частично изменяет услугу: GET → максимум один полный CAS PUT; пропущенные поля сохраняются. |
| `patchBehaviorSettings` | — | Частично изменяет настройки поведения услуги: заменяются только переданные поля, остальные сохраняются. |
| `patchSolutionData` | — | Полный GET карточки → no-op либо один CAS PUT выбранных настроек с сохранением корректных соседей. |
| `patchTags` | — | Добавляет и удаляет теги одной записью: `GET` → `PUT .../tags` с проверкой прочитанной версии. Итог — текущие теги без `remove`, затем отсутствующие теги из `add` в порядке входа; уже имеющиеся при добавлении и отсутствующие при удалении игнорируются. Итог совпал с прочитанным (в том числе пустая правка) — запись не выполняется (`changed: false`). |
| `prepareAndUploadFiles` | — | Готовит аватар элемента для `create` / `patch`: загружает новый файл и возвращает фрагмент `{ image? }`. Сам элемент не сохраняет. Набор — не больше одного файла, и он сам становится аватаром `image`: новый файл → `{ image: { id } }`; `[current.image]` → `{}`; пустой набор (`null` / `[]`) при `current.image` → `{ image: null }`, иначе `{}`. Формат файла не проверяется. `options.avatarTransform` (сжатие) получает новый файл до загрузки; загружается его результат. Иконка-пресет контекста: `{ body: buildContextIconSvgBytes(...), fileName: "{preset}.svg" }`. Проверки до HTTP (`InvalidInput`): `entries === undefined`, больше одного файла, прикреплённый файл без `current` или не равный `current.image`. Файл, загруженный перед неудачным create, остаётся непривязанным. |
| `prepareFileUploadUrls` | — | То же, что `prepareAndUploadFiles`, но байты загружает клиент: метод получает presigned URL и возвращает `{ uploads, fragment, expiresAt }`. Новый файл задаётся описанием без байтов (`FileUploadDescriptor`: `fileName`, `contentType?`, `fileSize?`, `clientKey?`). Правила набора те же: один файл, `[current.image]` → без изменений, пустой набор при `current.image` → `image: null`. |
| `refreshSession` | `PUT /api/v1/services/{serviceId}/session` | получить/обновить сессию услуги по событию сессии `caseId` (сервер без `caseId` запрос не выполняет). |
| `reject` | `PUT /api/v1/services/{torrowId}/participation/reject` | body: **`profileId`**. |
| `rejectOffer` | `PUT /api/v1/services/{torrowId}/participation/rejectoffer` | invitee отклоняет приглашение. **`Offered`** → **`Rejected`**. Body: **`profileId`**. В UI часто только Hide announcement без этого вызова. |
| `removeFromPersonalList` | `DELETE /api/v1/services/personallist/{id}` | убирает элемент из личного списка текущего пользователя; сам элемент не удаляется. |
| `removeTags` | — | Удаляет перечисленные теги; отсутствующие игнорируются, остальные теги не меняются. `GET` → `PUT .../tags` с проверкой прочитанной версии; нечего удалять — запись не выполняется (`changed: false`). У услуги и ресурса тег настройки поведения во входе — `InvalidInput` до HTTP с `problems[]` (путь `tags[i]`). |
| `requestAccess` | `PUT /api/v1/services/{torrowId}/participation/requestaccess` | запрос доступа (не-владелец). Body: **`profileId`**. Новый участник → **`Requested`**; некоторые существующие состояния → **`Accepted`**. Проверять возвращённый participantState; после Accepted заново прочитать элемент и проверить полноту содержимого. Владелец своего item вызвать не может. Дальше: {@link grantAccess} / {@link declineAccess} / {@link revokeAccessRequest}. |
| `revokeAccessRequest` | `PUT /api/v1/services/{torrowId}/participation/revokerequest` | requester отменяет свой запрос. **`Requested`** → **`Revoked`**. |
| `revokeOffer` | `PUT /api/v1/services/{torrowId}/participation/revokeoffer` | владелец отзывает приглашение. **`Offered`** → **`Revoked`**. Body: `profileIds[]`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `saveToMindMap` | `PUT /api/v1/services/{torrowId}/savetomindmap` | сохранить в личный список / mind map. Это же **accept** приглашения (`Offered` → `Accepted`); отдельного `acceptOffer` нет. Также: open/link save без одобрения; save по **`securityToken`** (Reader / Owner link). Флоу: `docs/guides/participation.md`. Тот же маршрут кладёт элемент в личную структуру (`parentItemId`, `offlinable`, `userProfileId`); размещение существующего элемента без участия — `client.links.attach` (см. `docs/guides/relations.md`). |
| `sendLink` | `PUT /api/v1/services/{itemId}/sendlink` | in-app «вот ссылка» другому профилю. Announcement **`SendLinkOfItem`**. **Не** создаёт `Offered` и не меняет participation (не путать с {@link share}). |
| `setGroup` | `PUT /api/v1/services/{torrowId}/group/set` | Делает элемент группой: роли, которые могут включать в неё элементы, читать, искать и менять её элементы и подписчиков (`SetGroupItemReq`). |
| `setPaymentResources` | — | Подключает, заменяет или отключает оплату существующей услуги: один GET → максимум один CAS PUT всей услуги, без retry и readback. |
| `share` | `PUT /api/v1/services/{torrowId}/participation/share` | владелец приглашает профили. Создаёт **`Offered`** (+ тип из body); invitee — announcement **`ShareItem`**. Принять = {@link saveToMindMap} (отдельного `acceptOffer` нет). Отозвать = {@link revokeOffer}. Флоу: `docs/guides/participation.md`. Текст ошибок `failedToParticipate[].torrowError.message` — на языке запроса (`TorrowClientConfig.language`). |
| `unsetGroup` | `PUT /api/v1/services/{torrowId}/group/unset` | Снимает с элемента роль группы. |
| `update` | — | Полностью обновляет услугу (`PUT /api/v1/services/{body.id}`); изменённые `behaviorSettings` сохраняются второй записью. |
| `updateAccounts` | `PUT /api/v1/services/{torrowId}/updateaccounts` | Привязывает к элементу и отвязывает от него учётные записи (`accountId`, `include`); ответ — что включено и исключено. |
| `updateAlias` | `PUT /api/v1/services/{itemId}/alias` | Задаёт личный псевдоним элемента текущего пользователя (`null` снимает). |
| `updateBehaviorSettings` | — | Полностью заменяет настройки поведения услуги: пропущенные поля очищаются, обычные теги сохраняются. |
| `updateFeedbackOptions` | `PUT /api/v1/services/{torrowId}/feedbacks/options` | Задаёт вид отзывов элемента (`feedbackType`): какие оценки и сообщения отзывов принимаются. |
| `updateIntegrations` | `PUT /api/v1/services/{torrowId}/integrations` | Заменяет список интеграций элемента (`integrationIds` — id из `client.integrations`). |
| `updateLastUsageTime` | `PUT /api/v1/services/{itemId}/lastusagetime` | тело ISO date-time string. |
| `updateMasterInfo` | `PUT /api/v1/services/{torrowId}/masterinfo` | Задаёт мастер-элемент элемента и его версию (`masterItemId`, `masterItemVersion`). |
| `updateNotificationWayList` | `PUT /api/v1/services/{itemId}/notificationwaylist` | Заменяет способы доставки уведомлений текущего пользователя по элементу. |
| `updateOfflinable` | `PUT /api/v1/services/{itemId}/offlinable` | Включает или выключает доступность элемента офлайн для текущего пользователя. |
| `updateOrder` | — | Изменяет заказ на услугу одним запросом — `PATCH /api/v1/services/{serviceId}/updateorder`. |
| `updateOrderInfo` | — | Изменяет сведения заказа (дату, комментарий и др.) — `PATCH /api/v1/services/{serviceId}/updateorderinfo`. |
| `updateParticipationProfile` | `PUT /api/v1/services/{itemId}/participation/profile` | Меняет профиль, от имени которого текущий пользователь участвует в элементе. |
| `updateParticipationType` | `PUT /api/v1/services/{torrowId}/participation/{participantProfileId}/type` | Меняет тип участия (роль) участника `participantProfileId` в элементе: Owner, Manager, Participant, … |
| `updatePersonalListOrder` | `POST /api/v1/services/personallist/updateorder` | Меняет порядок элементов в личном списке текущего пользователя. |
| `updatePersonalSolutionData` | `PUT /api/v1/services/{itemId}/personalsolutiondata` | Заменяет личные настройки элемента текущего пользователя (например, `favoriteOrder`). |
| `updatePublicity` | `PUT /api/v1/services/{torrowId}/publicity` | только Personal, PublicWithRequest, PublicAvailable или Link. |
| `updateReminders` | `PUT /api/v1/services/{itemId}/reminders` | заменяет весь список личных напоминаний текущего пользователя на элементе; `[]` очищает. Ответ — `ObjectInfo` личной связи пользователя с элементом, не самого элемента. |
| `updateSolutionData` | — | Полная запись настроек карточки без внутреннего чтения; имена типов переводятся в wire-коды. |
| `updateTags` | `PUT /api/v1/services/{torrowId}/tags` | заменяет весь список тегов; `[]` очищает. |
| `updateTorrowAccountId` | `PUT /api/v1/services/{torrowId}/torrowaccount/id` | тело: JSON-string account id. |
| `updateUniqueName` | `PUT /api/v1/services/{itemId}/uniquename` | Задаёт уникальное имя элемента — короткий публичный адрес (`getByUniqueName` читает по нему). |

## client.services.storage

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `generateFileId` | — | Id нового файла (тип **File**) в шарде владельца, без запроса к API. Загружайте файл в puturl того элемента, к которому он будет прикреплён, и передавайте его id как `ownerTorrowId`. |
| `getImageInfo` | — | Полная карточка без аватара → null (1 GET); иначе FileInfo из image/info (2 GET). Требуется доступ к Full. |
| `getImagePutUrl` | `GET /api/v1/services/{itemId}/image/puturl` | presigned URL для загрузки аватара. |
| `uploadImage` | — | Загружает файл аватара: `image/puturl` + PUT байтов. Возвращает ссылку `{ id }` для `image` в create/patch. Сам элемент не меняется. Файл загружается в puturl элемента `itemId` (он может ещё не существовать — так загружают файл до create); прикрепить его можно только к этому элементу. Файл, не попавший в элемент (например, после неудачного create), остаётся непривязанным: SDK и сервер его не удаляют. Основной путь установки аватара — `prepareAndUploadFiles` фасада. Права на загрузку — как у {@link getImagePutUrl}: изменение существующего элемента или вход для ещё не созданного; без `Authorization` — `AuthenticationRequired`. |

## client.user

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `completeDelete` | `DELETE /api/v1/user/delete/complete` | Завершает удаление пользователя кодом подтверждения. |
| `count` | `GET /api/v1/user/count` | публичный счётчик пользователей (без Bearer ок). |
| `getLoyaltyCard` | `GET /api/v1/user/loyaltycard` | Личная карта лояльности текущего пользователя. |
| `initDelete` | `DELETE /api/v1/user/delete/init` | Начинает удаление пользователя: сервер отправляет код подтверждения. |
| `register` | — | Регистрирует пользователя для учётной записи текущего access-токена — `POST /api/v1/user/register`. |
| `updatePlace` | `PUT /api/v1/user/place` | Задаёт место (город) профиля пользователя. |

## client.user.accounts

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `completeAdd` | `POST /api/v1/user/accounts/add/complete` | Завершает добавление учётной записи (телефона, email) пользователю кодом подтверждения. |
| `delete` | `DELETE /api/v1/user/accounts/delete` | Удаляет учётную запись пользователя. |
| `initAdd` | `POST /api/v1/user/accounts/add/init` | Начинает добавление учётной записи пользователю: сервер отправляет код подтверждения. |
| `list` | `GET /api/v1/user/accounts` | Учётные записи (телефоны, email) текущего пользователя. |

## client.user.calendars

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `getTimetable` | — | Исходные события текущего пользователя — `PUT /api/v1/user/timetable`. `take/skip` делят серверные строки; повторы явно разворачивает `expandRecurringTimetableCases` после чтения нужных страниц. Права на строки определяет сервер. |
| `list` | `GET /api/v1/user/calendars` | Календари текущего пользователя (личные и подключённые). |
| `update` | `PUT /api/v1/user/calendars/update` | Изменяет настройки календарей текущего пользователя. |

## client.user.devices

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `delete` | `DELETE /api/v1/user/devices/{deviceId}` | Удаляет устройство пользователя (выход на нём). |
| `getSettings` | `GET /api/v1/user/devices/{deviceId}/settings` | `settings` как JSON (`null` если не распарсилось). |
| `list` | `GET /api/v1/user/devices` | Устройства, на которых выполнен вход текущего пользователя. |
| `updateSettings` | `PUT /api/v1/user/devices/{deviceId}/settings` | принимает JSON, на wire уходит string в query. `null`/`undefined` → `"{}"` (пустой query `settings=` шлюз отклоняет VALIDATION_FAILED). |

## client.user.notifications

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `listDefaultWays` | `GET /api/v1/user/defaultnotificationways` | Способы доставки уведомлений текущего пользователя по умолчанию. |
| `listDeliveryWays` | `GET /api/v1/user/deliveryways` | Доступные пользователю способы доставки уведомлений (мессенджеры, push, email). |
| `updateDefaultWays` | `PUT /api/v1/user/defaultnotificationways` | Заменяет способы доставки уведомлений по умолчанию. |

## client.user.preferences

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `get` | `GET /api/v1/user/preferences` | язык и часовой пояс аккаунта текущего пользователя. |
| `update` | `PATCH /api/v1/user/preferences` | меняет только заданные поля; повтор с теми же значениями ничего не записывает. Тело — обычный JSON-объект, не документ JSON Patch. Неподдерживаемый язык или пояс не из списка IANA сервера — 400 (`InvalidInput`); SDK не повторяет запрос без пояса. Нет ни одного поля — `InvalidInput` до запроса. |

## client.user.profiles

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `create` | `POST /api/v1/user/profiles` | создать Профиль по телу **`UserProfileItemForAdd`** (контакт для write + поля Профиля). Тело перед POST проходит через {@link prepareUserProfileItemForAdd}. Возвращает созданный **`ContactItem`** (`AddProfileResp.profile`). |
| `createDefault` | `POST /api/v1/user/defaultprofile` | создать и назначить дефолтный профиль. Тело перед POST проходит через {@link prepareUserProfileItemForAdd} (как у {@link create}). |
| `createFromContact` | `PUT /api/v1/user/profiles` | в OpenAPI тело **JSON-строка** (id существующего контакта), не объект. Добавляет этот контакт как Профиль; возвращает **`ContactItem`** (`AddProfileResp.profile`). |
| `delete` | `DELETE /api/v1/user/profiles/{profileId}` | снять связь Профиля, сохранив другой Профиль и выбранный SDK default. Проверяет список и default до DELETE; fallback default может повторно прочитать список, но первый снимок остаётся условием. Успех возвращает `personalContactList` как `ContactItem[]`; Contact не удаляется. GET→DELETE не атомарны. |
| `getDefault` | — | Возвращает серверный профиль по умолчанию (`GET /api/v1/user/defaultprofile`). Если ответ null или пуст, выбирает первый профиль из {@link list} в серверном порядке; при пустом списке возвращает null. Запасной выбор только читает данные и не назначает серверный default. Ошибки передаются вызывающему коду; один signal отменяет оба запроса. |
| `list` | `GET /api/v1/user/profiles` | список Профилей текущего пользователя. Возвращает **`profileList`** из ответа API (пустой массив, если поля нет или **`null`**). |
| `setDefault` | `PUT /api/v1/user/defaultprofile` | назначает только Contact, доказанно входящий в Профили учётной записи. Предварительный список и целевой PUT используют один signal; между ними возможна серверная гонка. При отказе `TorrowSdkError.effects` описывает только целевой PUT, а не предварительный GET. |
| `updateProfileProperties` | `PUT /api/v1/user/profiles/{profileId}/profileproperties` | обновить расширенные свойства Профиля (цвет, доступность и т.д., см. тип `ProfileProperties`). Возвращает **`torrowObject`** из ответа (если сервер его прислал). |

## client.user.settings

| Метод | HTTP | Назначение |
| --- | --- | --- |
| `get` | `GET /api/v1/user/settings` | `settings` как JSON (`null` если пусто/не распарсилось). |
| `getTimeZone` | — | Читает проверенную IANA-зону текущего пользователя из `settings.place.timeZone`. Отсутствующая, повреждённая или не поддержанная средой зона даёт `null`. Ошибки GET и отмена запроса сохраняются; зона процесса не используется. |
| `update` | `PUT /api/v1/user/settings/update` | принимает JSON в `settings`, на wire уходит string. `null`/`undefined` → `settings: null` в теле. |
