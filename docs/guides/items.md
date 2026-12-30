# Элементы: чтение, запись, частичное обновление

Руководство по контрактам item-фасадов (`client.contacts`, `notes`, `contexts`, `calendars`, `services`,
`resources`, `cases`, `loyalty.systems`, `loyalty.cards`). Понятия — [concepts.md](../concepts.md); полный список
методов — [sdk-methods.md](../agents/sdk-methods.md).

## Модели SDK и DTO OpenAPI

Методы фасадов возвращают модели SDK (`ContactItem`, `NoteItem`, `ServiceItem`, …) с нормализацией чтения,
описанной ниже. `client.raw` типизирован путями OpenAPI и возвращает DTO без нормализации; именованные DTO с
суффиксом `Dto` экспортирует вход `@torrow/sdk-client/openapi`. Ответ любой операции преобразует в `Date` только
поля `date-time` из OpenAPI.

## Массивы и теги при чтении

В read-моделях карточек, ссылок и представлений фасады исключают `null` у `tags`: у необязательного поля
серверный `null` удаляет ключ, полученный `[]` сохраняется; у обязательного поля `null` заменяется на `[]`.
`listTags` возвращает `[]` на HTTP 204 или JSON `null`. Методы `list` всегда возвращают массив.

Теги меняют `updateTags(id, tags)` (полная замена, очистка — `[]`), `addTags` / `removeTags` (только перечисленные).
У услуги и ресурса теги настроек поведения эти методы сохраняют: их меняют `getBehaviorSettings` /
`updateBehaviorSettings` (полная замена) / `patchBehaviorSettings` (слияние) — см.
[service-behavior-settings.md](service-behavior-settings.md). Тег `HideMessengerNotifications`
(`hideMessengerConnectUi`) скрывает UI подключения уведомлений Telegram и Max.

## Заметки

`NoteType`: `Html`, `Markdown`, `Text`; прочие серверные строки при чтении становятся `Text`. `NoteItem.data`
всегда строка (`null` → `""`). Создание и полный `update` принимают `NoteItemForCreateOrUpdate` с обязательным
`data`; очистка содержимого — `data: ""`.

## Создание и опции записи

`create(body, options?)` принимает `ItemCreateOptions` (`profileId`, `parentId`, `publicityType`, …),
`update` / `patch` — `ItemWriteOptions` (`versionToCheck`, `isNeedAnnouncement`, `profileId`, `securityToken`,
`signal`). Опция, которую эндпоинт домена не поддерживает, — `InvalidInput` до HTTP с
`problems[0].code = ItemInputProblemCode.UnsupportedOption`.

`update` всегда проверяет версию элемента и берёт её из `meta.version` тела, поэтому прочитанный элемент записывается обратно
без опций:

```ts
const note = await client.notes.get(noteId);
await client.notes.update({ ...note, name: "Новое имя" });
```

Если элемент успели изменить после чтения, приходит `VersionConflict`: прочитайте его заново и повторите правку. Тело,
собранное без `meta`, передавайте с `versionToCheck`; если заданы обе версии, действует опция. Без версии — `InvalidInput`
до HTTP с `problems[0].code = ItemInputProblemCode.VersionRequired`.

## Настройки карточки

`create` не принимает `solutionData`. Создайте элемент, затем задайте раскладку отдельным вызовом:
`patchSolutionData` меняет выбранные поля, `updateSolutionData` заменяет настройки целиком. SDK переводит имена
`LayoutType` и `BlockObjectType` в числовые коды сервера; чтение и `raw` сохраняют числовые поля OpenAPI.

## Частичное обновление (`patch`)

`patch(id, fields, options?)` есть у контекстов, контактов, заметок, календарей, услуг, ресурсов, дел и систем
лояльности. SDK читает полный элемент, сохраняет пропущенные поля и отправляет не больше одного полного PUT с
проверкой версии. Объекты и массивы заменяются целиком. Неизвестные и системные поля, пустой patch и явный
`undefined` отклоняются до HTTP (кроме `rid: undefined` во вложенных структурах с RID).

Результат — `{ itemId, item, changed }`: при отсутствии изменений `item` — прочитанный элемент, иначе ответ PUT.
Повторов, повторного чтения и отката нет. Отказ содержит `effects` целевой записи: `NotApplied`, `Unknown`,
`Applied`; после `Unknown` прочитайте состояние перед новой записью.

Исключение из замены целиком — `checkinPermission` в `services.patch` и `cases.patch`. Уровень доступа и «Повторная
регистрация» — независимые настройки, поэтому непереданная сохраняется:
`{ checkinPermission: { consumerMinTimeSecBetweenCasesInService: 18000 } }` не закроет запись для гостей.
`consumerMinTimeSecBetweenCasesInService: null` снимает «Повторную регистрацию», `checkinPermission: null` — обе
настройки. `create` и `update` ничего не подставляют: без `userAccessLevel` сервер сохранит `Authenticated`, поэтому для
записи без входа передавайте `UserAccessLevel.Unauthenticated` каждый раз.

Цена услуги, ресурса и дела задаётся только через `priceInfo.settings`. Пропуск `priceInfo` сохраняет цены,
непустой `settings` заменяет их целиком. В `services.patch` и `{ priceInfo: null }`, и
`{ priceInfo: { settings: [] } }` очищают цену. Пример —
[`services-patch-price.ts`](../../examples/node/item-services/services-patch-price.ts).

## Вложенные RID

Фасады создают недостающие `rid` у поддержанных вложенных структур (адреса, коммуникации и даты контакта,
интервалы и исключения расписания, действия дела, напоминания) и отклоняют некорректные непустые значения до
запроса. Отсутствующий ключ, `undefined`, `null` и пустая строка означают «сгенерировать». Чтобы идентичность
пережила повтор, задайте `generateRid()` заранее. При копировании элемента удалите исходные `rid` или задайте
новые. `client.raw` RID не добавляет.

## Полный `update` услуги и `personalInfo.meta`

`services.update` может изменить `personalInfo.meta`, даже если меняется только название: сервер обновляет
персональные ссылки участников после сохранения услуги. `meta` услуги и `personalInfo.meta` имеют независимые
версии: `service.meta` относится к самой услуге, `personalInfo.meta` — к связи текущего участника с ней. Равенства ожидать
не следует. `isNeedAnnouncement: false` отключает объявление, но не обновление персональных связей.

При записи проверяется версия услуги, а не персональной связи: `meta.version` прочитанной услуги или `versionToCheck`.

Например, после переименования изменятся обе версии:

| | `name` | `meta.version` | `personalInfo.meta.version` |
| --- | --- | --- | --- |
| До | `Услуга` | 32 | 12 |
| После | `Новое имя` | 33 | 13 |

Это не потеря данных: роль, alias, операции и настройки в `personalInfo` при переименовании сохраняются. Восстанавливать
прежние метаданные связи не нужно. Описано поведение полного `services.update`; для других типов элементов и отдельных
методов его проверяйте сами.

## Доступ к содержимому

Успешное чтение может вернуть карточку без содержимого. Показывайте содержимое при
`personalInfo.itemContentType === ItemContentType.Full`; отдельные действия разрешает `personalInfo.operationList`
(`UpdateItem`, `RequestAccessToItem`, …). Обработка отказов — [item-access-errors.md](item-access-errors.md).

## Размещения и группы

Точное размещение «родитель → элемент» (`PlacementKind.User` / `Pinned`) — `client.links`: `attach`, `detach`,
`get`, `list`, `reorder`, `update`. Результат записи — `PlacementWriteStatus`: `Applied`, `NoOp` или `Unknown`
(после `Unknown` нужна явная проверка, а не слепой повтор). Членство в группах — `client.groups`. Сценарии —
[relations.md](relations.md).
