# Links examples

Размещения элементов в mind map — **`client.links`**: User-связь (личная ветка текущего пользователя) и Pinned
(прикрепление к общей структуре родителя), `PlacementKind`. Запись — одна пара за вызов (`attach` / `detach` /
`update`); для нескольких child — цикл. Чтение — `get` (одна пара) и `list(childItemType, { kind, parentId? })`.
Флоу: [`docs/guides/relations.md`](../../../docs/guides/relations.md).

Сессия: [`../_shared/README.md`](../_shared/README.md). Запуск: `npx tsx --env-file=.env examples/node/links/<file>.ts`.

Helpers: [`../_shared/links-example.ts`](../_shared/links-example.ts).

Assert: ACK записи (`status: Applied`) и membership в `links.list` **обязательны**; `itemLink.linkType` — best-effort
(`assertLinkTypeIfPresent` warn + skip, если поля нет).

## Файлы

| Намерение | SDK | Пример |
|-----------|-----|--------|
| Pinned: прикрепить → прочитать → открепить | `links.attach` / `get` / `list` / `detach` | `links-pinned-attach-detach.ts` |
| User: личная ветка → прочитать → снять | `links.attach` / `get` / `list` / `detach` | `links-user-attach-detach.ts` |
| Свойства существующей связи (alias / tags / order) | `links.update` | `links-update.ts` |
| Переход User ↔ Pinned | `links.pin` / `links.unpin` | `links-pin-unpin.ts` |
| Порядок дочерних элементов | `links.reorder` | `links-reorder.ts` |
| Личный список под parent и корневой; отказы входа | `links.list` (User) | `links-list-user-root.ts` |
| Карта лояльности под программой (`saveToMindMap` с `parentItemId`) | `links.list(TorrowObjectType.LoyaltyCard, …)` | `loyalty-cards-links-list-user.ts` |

Членство в группах — **`client.groups`**, примеры в [`../groups/`](../groups/) (включая Pinned + group:
`groups-attach-then-include.ts`).  
Принятие приглашения / сохранение по ссылке — `saveToMindMap` item-фасада, **`../participation/`**.
