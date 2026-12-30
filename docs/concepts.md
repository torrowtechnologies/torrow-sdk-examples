# Понятия Torrow

Короткая сводка предметной модели для тех, кто начинает работать с SDK. Термины записи, оплаты, действий заказа
и расписаний — в [глоссарии клиента](../packages/sdk-client/GLOSSARY.md); методы — в
[таблице методов](agents/sdk-methods.md).

<!-- readme-check-prelude
declare const client: import("@torrow/sdk-client").TorrowClient;
-->

## Элемент и его типы

**Элемент** (item) — основная запись Torrow с идентификатором, именем, тегами, метаданными (`meta.version`) и
персональными сведениями текущего пользователя (`personalInfo`). Тип элемента определяет фасад клиента:

| Тип | Фасад | Что это |
| --- | --- | --- |
| Контакт | `client.contacts` | человек или организация: коммуникации, адреса, даты |
| Заметка | `client.notes` | текст (`NoteType`: `Html`, `Markdown`, `Text`) |
| Контекст | `client.contexts` | папка-тема, объединяющая другие элементы |
| Календарь | `client.calendars` | расписание событий |
| Услуга | `client.services` | то, на что записываются: шаги, ресурсы, цена, действия заказа |
| Ресурс | `client.resources` | исполнитель, место, товар или способ оплаты для услуг |
| Дело | `client.cases` | событие или заказ (запись на услугу) |
| Система и карта лояльности | `client.loyalty.systems`, `client.loyalty.cards` | программа лояльности и карта участника |

У всех фасадов элементов одинаковые основные методы: `get`, `list`, `create`, `update`, `delete`, теги, участие.
Контракты чтения и записи — [руководство по элементам](guides/items.md).

**Теги** (`tags`) — список строк трёх видов. SDK отдаёт список полностью и даёт признак каждого вида; что показывать
пользователю, решает приложение.

| Вид | Пример | Как распознать |
| --- | --- | --- |
| Простой тег | `vip` | `!isCategoryTag(tag)` |
| Тег с категорией `<значение>:<категория>` | `Москва:Город` | `isCategoryTag(tag)`; части — `parseItemTag(tag)` |
| Тег настройки поведения услуги или ресурса | `60:DisableUpdateOrderTime`, `HideMessengerNotifications` | `isServiceBehaviorSettingsTag` / `isResourceBehaviorSettingsTag` |

Значения настроек поведения читают не из строки тега, а из `behaviorSettings` или, если есть только список тегов,
функциями `parseServiceBehaviorSettings` / `parseResourceBehaviorSettings`. Меняют настройки
`updateBehaviorSettings` / `patchBehaviorSettings` или `behaviorSettings` в теле `create` / `update` (SDK пишет их
второй записью тегов); методы тегов (`updateTags`, `addTags`, `removeTags`, `patchTags`)
теги настроек сохраняют и отклоняют попытку их изменить.

## Профиль пользователя

**Профиль** — контакт, привязанный к учётной записи (`profileType: MyProfile`). У одной учётной записи может быть
несколько профилей; от имени профиля пользователь участвует в элементах. Профили управляются через
`client.user.profiles`, а не через `client.contacts`. Идентификатор профиля равен идентификатору его контакта.

Профиль не путать с полем `visitCard` (три слота отображения на любом контакте) и с экранной «визиткой».
Подробно — [examples/node/profiles/README.md](../examples/node/profiles/README.md).

```ts
const profile = await client.user.profiles.getDefault();
if (!profile?.id) {
  throw new Error("У учётной записи нет профиля");
}
// SDK не выбирает профиль сам: передайте его явно при создании элемента.
await client.notes.create({ name: "Заметка", data: "Текст" }, { profileId: profile.id });
```

## Участие

**Участие** — персональная связь «профиль ↔ элемент» с ролью (`ParticipantType`: `Owner`, `Manager`, `Editor`,
`Reader`, …) и состоянием (`ParticipantState`: `Offered`, `Requested`, `Accepted`, …). Владелец приглашает
(`share`), другой пользователь просит доступ (`requestAccess`), приглашение принимают (`saveToMindMap`).
Элемент виден пользователю в личном списке (`list`) благодаря участию. Флоу —
[docs/guides/participation.md](guides/participation.md).

## Размещение

**Размещение** — связь «родитель → элемент» в карте элементов пользователя: личное (`PlacementKind.User`) или
закреплённое (`PlacementKind.Pinned`) с подписью и порядком. Размещения меняет `client.links`
(`attach`, `detach`, `reorder`, `update`). Размещение не создаёт участия и не даёт прав. Флоу —
[docs/guides/relations.md](guides/relations.md).

## Группа

**Группа** — элемент, в который включены другие элементы как члены (например, контакты в группе). Членство меняет
`client.groups` (`include`, `exclude`, `update`); группы элемента читает `listGroups` фасада элемента. Группа
ресурсов услуги — другое понятие (шаг записи), см. глоссарий.

## Публичность

**Публичность** (`PublicityType`) задаётся при создании элемента и определяет, кто его видит:

| Значение | Видимость |
| --- | --- |
| `Personal` | владелец и явно добавленные участники (по умолчанию) |
| `Link` | любой, у кого есть ссылка |
| `PublicWithRequest` | элемент виден всем, содержимое — по запросу доступа |
| `PublicAvailable` | элемент и содержимое доступны всем |

Публичный элемент читает гостевой клиент `new TorrowClient()` без входа; доступ по ссылке передаётся гостевым
`securityToken` в опциях вызова.
