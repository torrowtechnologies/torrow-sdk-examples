# Profiles examples

Профиль пользователя Torrow — это **`ContactItem`** с `profileType: ProfileType.MyProfile`, привязанный к учётной записи через **User API** (`/api/v1/user/profiles`), а не через обычный CRUD `/api/v1/contacts`.

**Id профиля = id контакта.** В элементах (notes, services, …) участие идёт через `personalInfo.profileId` / query `profileId`.

Сессия: [`../_shared/README.md`](../_shared/README.md). Запуск из корня: `npx tsx --env-file=.env examples/node/profiles/<file>.ts`.

## Методы SDK

| Намерение | SDK | Пример |
|-----------|-----|--------|
| Список Профилей | `client.user.profiles.list` | `user-profiles-list.ts` |
| Создать Профиль (тело) | `client.user.profiles.create` | `user-profiles-add-body.ts` |
| Зарегистрировать контакт как Профиль | `client.user.profiles.createFromContact` | `user-profiles-add-by-contact-id.ts` |
| Свойства карточки (цвет, заметка) | `client.user.profiles.updateProfileProperties` | `user-profiles-update-properties.ts` (ответ — `TorrowObject`, сверка через `list`) |
| Удалить Профиль | `client.user.profiles.delete` | `user-profiles-remove.ts` |
| Дефолтный Профиль (read-only) | `client.user.profiles.getDefault` | `user-profiles-default.ts` |

`client.user.profiles.getDefault()` возвращает `Promise<ContactItem | null>`: сначала читает серверный default; при JSON `null` или успешном пустом ответе получает `profiles.list()` и выбирает первый профиль в серверном порядке. Если список пуст, возвращает `null` (никогда `undefined`). Запасной выбор не назначает default на сервере и не создаёт профиль. Ошибки обоих запросов передаются вызывающему коду; один `AbortSignal` применяется ко всей цепочке.

`client.user.profiles.setDefault(contactId)` сначала проверяет точное членство Contact в пригодном `profiles.list()` и только затем отправляет один PUT. Обычный Contact сначала явно добавляют через `profiles.createFromContact`. Ошибка `TorrowSdkError` содержит `detail.domain: Profiles`, стабильную `reason` для защитных отказов и `Remote/Write` effect целевой записи. После начала PUT без пригодного ответа effect равен `Unknown`; повторять запись вслепую нельзя. Проверка GET→PUT не атомарна.

`client.user.profiles.delete(profileId)` проверяет полный список Профилей, присутствие цели, наличие другого Профиля и выбранный SDK default. При null серверного default защищается первый Профиль fallback-списка; расхождение с первым проверенным списком останавливает DELETE. Ошибка также имеет домен `Profiles` и `Remote/Write` effect: до DELETE `NotApplied`, после начала без успешного ответа `Unknown`. Метод снимает профильную связь, не удаляет Contact. Сервер может отказать из-за связанных элементов; GET→DELETE не атомарны.

Перед созданием элемента проверяй `const profileId = (await client.user.profiles.getDefault())?.id`; если id отсутствует, остановись до записи с сообщением об отсутствии доступного профиля. Передай найденный id явно в опциях create — SDK не выбирает профиль автоматически при создании элемента.

Результат этого метода не позволяет узнать, задана ли серверная настройка default. Поэтому `../user/user-default-profile-set.ts` сохраняет и проверяет точную настройку отдельным публичным `client.raw.get<ContactItemDto | null | undefined>("/api/v1/user/defaultprofile")`. Это узкое чтение для восстановления; записи остаются через фасады. Без исходного серверного default сценарий останавливается до записи: публичный SDK не умеет восстанавливать отсутствие настройки.

Primary create — **`profiles.create`**. `addByContactId` — вторичный путь (существующий контакт → Профиль). Удаление Профиля — **`profiles.delete`**, не `contacts.delete`. В `add-by-contact-id`: owner для `contacts.create` — id из `profiles.list` если есть, иначе seed `profiles.create` (остаётся на учётке: последний Профиль + reuse на следующих запусках); после успешного `addByContactId` — `profiles.delete` только нового профиля; если `contacts.create` успел, а регистрация нет — `contacts.delete` orphan-контакта.

Mutating-примеры создают эфемерный Профиль с префиксом имени `SDK profiles example …`. Перед снятием связи они проверяют другой Профиль и выбранный SDK default. Если условие не доказано, временный Профиль остаётся для ручной проверки; примеры не назначают произвольный default. Не вызывай `remove(list()[0])`.

## Профиль vs `visitCard` vs UI «визитка»

| Понятие | Что это |
|---------|---------|
| **Профиль** | `ContactItem` на учётке (`profileType: MyProfile`), API `client.user.profiles.*` |
| **Поле `visitCard`** | 3 слота отображения на **любом** контакте (`fields`, `expression` + `value`); create/update через `client.contacts.*` (и `profiles.create` / `createDefaultProfile`); SDK при write добивает ровно 3 слота |

`profiles.create` и `user.profiles.createDefault`, как и Contact CRUD, создают
отсутствующие `rid` в `addresses[]`, `communications[]` и `dates[]` на
независимой копии входного тела. Явный валидный 24-hex `rid` сохраняется. Если
идентичность должна пережить повторный вызов, заранее вызовите `generateRid()`
и сохраните результат в исходном draft.
| **«Визитка»** в приложении Torrow | Часто ярлык для **Профиля** (`MyProfile` / `AnyProfile`), не для поля `visitCard` |

Детали слотов / `expression` — канон в `@torrow/sdk-docs` (`contactVisitCardFieldDoc`). Карта намерений: [`docs/agents/capability-map.md`](../../../docs/agents/capability-map.md).

Приложение Torrow пересчитывает `visitCard.fields[].value` из `expression` и полей контакта перед save; это не отдельный метод API.

## Antipatterns

- Не создавай Профиль одним только `contacts.create` — без `profiles.create` / `addByContactId` контакт не станет Профилем учётной записи.
- Не путай `visitCard` с Профилем.
- Не удаляй «чужой»/единственный Профиль из `list()[0]` в примерах — только ephemeral id из текущего запуска.
- Лимит «визиток» в продукте (~20) — лимит **Профилей**, не слотов `visitCard`.

## Participation

Участник элемента = связь **профиль ↔ элемент**. Откуда брать `profileId` / `userProfileId`: `client.user.profiles.getDefault` (серверный default или первый доступный, с проверкой `null`), `client.user.profiles.list` при явном выборе или только что созданный `profiles.create`.

Смена профиля на элементе: `updateParticipationProfile` на item-фасаде.

Флоу share / requestAccess / ссылки: [`docs/guides/participation.md`](../../../docs/guides/participation.md), примеры [`../participation/`](../participation/). **E2E participation здесь не дублируем.**
