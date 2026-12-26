# Связи элементов (User / Pinned / Groups) — флоу

Иерархия и mind map: **User-связь**, **Pinned-связь**, членство в **группах** (ACL).  
Карта намерений: **`docs/agents/capability-map.md`** (§«Связи и mind map», строка групп).  
MCP: **`mcpRelationFieldCatalog`** (`LinkType`, `LinksSdkMethods`, `GroupsSdkMethods`, …).  
Примеры: **`examples/node/links/`**, группы — **`examples/node/groups/`** (канон проверки членов — `groups/notes-include-exclude.ts`).

**Не путать** с **`participation.md`**: participation — share / requestAccess / FSM ролей. Тот же HTTP `savetomindmap`
item-фасада там = принять приглашение / сохранить по ссылке; размещение существующего элемента — `client.links`.

---

## Модель `LinkType` (`ItemLink`) и `PlacementKind`

| `LinkType` | Смысл | Кто видит | SDK |
|------------|--------|-----------|-----|
| **`User`** | Личная ветка mind map под родителем | Только владелец связи | `client.links.attach({ parentId, childId, kind: PlacementKind.User })`; принятие/сохранение по ссылке — `client.<домен>.saveToMindMap` |
| **`Pinned`** | Структурное «прикрепить» к родителю | Участники родителя (по правам) | `client.links.attach({ parentId, childId, kind: PlacementKind.Pinned, alias?, tags?, order? })` |
| **`Group`** | В OpenAPI есть; приложение Torrow ссылку этого типа **не** строит | — | Членство групп — `client.groups` |
| **`Unknown`** | Служебное | — | — |

`PlacementKind` — вид размещения в SDK (`User` / `Pinned`), подмножество `LinkType`.

---

## `client.links` — один вход для размещений

| Намерение | Метод | REST |
|---|---|---|
| Прочитать одну пару | `links.get(parentId, childId, kind)` → `PlacementSnapshot` | `GET …/{parentId}/views/{user\|pinned}/{childId}` |
| Список детей одного типа | `links.list(childItemType, { kind, parentId?, tags?, take?, … })` | `GET …/{parentId}/views/{user\|pinned}`; User без `parentId` — `GET …/views/user` |
| Создать пару | `links.attach({ parentId, childId, kind, … })` → `PlacementWriteResult` | Pinned `PUT …/include/items`, User `PUT …/include/foruser` |
| Снять пару | `links.detach(parentId, childId, kind)` | Pinned `PUT …/exclude/items`, User `PUT …/exclude/fromuser` |
| Порядок детей | `links.reorder(parentId, kind, [{ childId, order }])` | `POST …/views/{user\|pinned}/updateorder` |
| Свойства пары | `links.update({ parentId, childId, kind, alias?, tags?, order? })` | Pinned alias/tags — RMW `include/items`; order — `updateorder` |
| User → Pinned | `links.pin(parentId, childId)` | `POST …/views/user/{childId}/pin` |
| Pinned → User | `links.unpin(parentId, childId)` | контакты `…/views/pinned/{childId}/unpin`, прочие `…/views/user/{childId}/unpin` |

REST-домен SDK выводит из ID: у `get`/`pin`/`unpin` — из `childId`, у `attach`/`detach` — из `parentId`, у `reorder` — из
`childId` позиций. `list` требует `TorrowObjectType` дочерних элементов: один родитель может содержать элементы разных
типов. Pinned без `parentId` и `tags` без `parentId` — `InvalidInput` (`LinkListProblemCode`) до HTTP.

`attach` пишет **одну** пару и проверяет ACK этой пары. Backend может сначала снять противоположный вид без общей
транзакции; `oppositeStatus` сообщает, что известно по ACK: у Pinned `include/items` отсутствие User-связи приходит как
`excludeResp: {success:false, linkMetaList:[]}` → `NoOp`; у User `include/foruser` отсутствие Pinned — как
`{success:true, linkMetaList:[]}` → `NoOp`; неполный или неоднозначный ACK — `Unknown`. Без readback и повтора.

Несколько детей — цикл `attach`/`detach`. Пакетные маршруты `include/*` / `exclude/*` с несколькими детьми и прямые
`views/*` create/delete доступны через типизированный `client.raw`.

### Практический алгоритм

1. Создать parent/child (обычно notes; ids из `create`).
2. `links.attach` нужного вида → проверить `status: Applied`.
3. Проверить membership через `links.list(childType, { kind, parentId })`.
4. Опционально `links.pin` / `links.unpin`. Не делайте вывод, что User-представление исчезнет после `pin`: сервер может
   временно вернуть ребёнка в обоих списках. Контракт pin — наличие child в Pinned-списке.
5. Cleanup: `links.detach` → удалить детей → родителя (`withPinnedItems: false`).

---

## Groups (ACL) — `client.groups`

Элемент с **`groupInfo`** (`setGroup` / `unsetGroup` item-фасада) задаёт роли include/read/search/update.

| Намерение | SDK |
|---|---|
| Сделать элемент группой | `client.notes.setGroup(itemId, SetGroupItemReq)` (item-слой) |
| Включить элементы в группы | `client.groups.include({ groupIds, itemPropertiesList, parentId? })` — домен по `groupIds` |
| Исключить из групп | `client.groups.exclude({ groupIds, itemIds })` — домен по `itemIds` |
| Переключатель групп одного элемента (как в приложении Torrow) | `client.groups.update(itemId, { groups: [{ groupId, include }], parentId?, tags?, alias? })` |
| Группы родителя, доступные для включения | `client.notes.listGroups(parentId)` — **не** члены группы |
| В каких группах элемент (в контексте родителя) | `client.notes.listItemGroups(itemId, { parentId })` |
| Члены группы | `client.search.notes({ groupIds })` (индекс асинхронный) |

Размещение и группа вместе: `links.attach` (Pinned), затем `groups.include` — `examples/node/groups/groups-attach-then-include.ts`.

---

## Антипаттерны

- Искать членов группы через **`listGroups`**.
- Путать participation **`saveToMindMap`** (accept / ссылка) с размещением `links.attach`.
- Путать **`LinkType.User`** с **`TorrowObjectType.UserLink`**.
- Считать `oppositeStatus: Unknown` доказательством того, что противоположная связь осталась.

---

## Границы SDK vs app

| В SDK | В app / вне SDK |
|-------|------------------|
| `links`, `groups`, item group HTTP | UI assign/attach модалки, toast «включить в группу» |
| Assert по `links.list` | Peer-проверка «pinned виден другому» (дорого; не в examples) |
