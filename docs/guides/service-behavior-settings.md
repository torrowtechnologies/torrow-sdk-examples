# Настройки поведения услуги и ресурса

`getBehaviorSettings`, `updateBehaviorSettings` (полная замена) и `patchBehaviorSettings` (частичное изменение) —
один API у `client.services` (`ServiceBehaviorSettings`) и `client.resources` (`ResourceBehaviorSettings`). Оба
домена меняют настройки одинаково и возвращают одну форму результата.

```typescript
const before = await client.services.getBehaviorSettings(serviceId);
const result = await client.services.patchBehaviorSettings(
  serviceId,
  { hideMessengerConnectUi: true },
  { versionToCheck: before.version },
);
// Очистка пользовательского названия заказа для отображения: только из полного предметного снимка.
const state = await client.services.getBehaviorSettings(serviceId);
if (state.problems.length) throw new Error("Нужны явные значения неоднозначных настроек");
const { orderName, ...settings } = state.settings;
await client.services.updateBehaviorSettings(serviceId, settings, { versionToCheck: state.version });
```

Чтение возвращает `BehaviorSettingsState { itemId, version, settings, problems }` (`problems[]` — общая форма
`{ code: BehaviorSettingsProblemCode, path, message }`); запись — `BehaviorSettingsWriteResult` с полем `changed`.
Версия — положительная int32 `meta.version` всего элемента. Опции чтения — `{ profileId?, securityToken?, signal? }`,
записи — `ItemWriteOptions { versionToCheck?, isNeedAnnouncement?, profileId?, securityToken?, signal? }`.
`profileId` принимает только услуга: `GET /api/v1/resources/{id}` его не принимает (`InvalidInput`,
`problems[0].code: UnsupportedOption`).

`orderName` — пользовательское название заказа для отображения в приложении. SDK сохраняет его в настройках услуги, а приложение использует при формировании заголовка. Серверное имя создаваемого заказа формируется независимо: «Заявка / Запись / Заказ» (либо английский вариант) по параметрам услуги, с добавлением номера при наличии нумератора. `orderName` это имя не меняет.

`patchBehaviorSettings` заменяет только переданные поля, остальные сохраняет. `updateBehaviorSettings` заменяет все
настройки: отсутствующие поля очищаются. Услуга: явные undefined/null и неизвестные поля отклоняются; строки
trim-нормализуются и не могут быть пустыми; `timeZone` — только имя зоны IANA (смещение `+03:00` — `InvalidInput`),
пишется каноническое имя; `disableCancelMyParticipationBeforeMinutes` — любое целое в пределах int32, как читает сервер (0 —
отмена запрещена с начала, отрицательное — разрешена ещё столько минут после начала); остальные числа — положительные
safe integer; UI-флаг читается как boolean; соглашения заменяются целиком, пустой массив очищает их. Ресурс: значения —
положительные safe integer, `undefined` в patch очищает поле. Запись семейства заменяет все его теги, в том числе
испорченные.

## Настройки в `create` / `update` элемента

`behaviorSettings` в теле `services.create` / `services.update` / `resources.create` / `resources.update` —
полная замена настроек, как `updateBehaviorSettings`. Значение проверяется до HTTP (`InvalidInput`), но в тело записи
элемента не входит: сервер теги из тела create/update не сохраняет. SDK пишет настройки **второй записью**
`PUT {basePath}/{id}/tags` сразу после записи элемента:

- **Основа второй записи** (теги и версия) — ответ записи элемента, если в нём есть массив тегов и `meta.version`;
  иначе — GET элемента. `itemContentType` ответа записи не проверяется: torrow.net отдаёт в ответе `POST` / `PUT`
  `Unknown` (чтение SDK показывает его как `NoRights`), хотя теги, версия и `SetItemTags` в нём есть (живая проверка
  2026-12-10). Поэтому GET не нужен: `create` с настройками — `POST` → `PUT …/tags`, `update` снимка без изменения
  настроек — один `PUT`, с изменёнными — `PUT` → `PUT …/tags`.
- **Право `SetItemTags`** проверяется только перед `PUT …/tags`: если настройки не меняются, оно не нужно. Нет права в
  ответе записи (или нет списка операций) — SDK перечитывает элемент GET и берёт основу и право из него (решение
  владельца 2026-12-10: ответу записи без `SetItemTags` не доверяем); нет права и в GET — `AccessDenied`.
- **`create`**: набор настроек без тегов (например, только `hideMessengerConnectUi: false`) второй записи не требует.
- **`update`**: сравниваются канонические теги настроек основы и переданных настроек. Совпали — второй записи нет
  (снимок «как прочитан», в том числе `ServiceBuilder.from` / `ResourceBuilder.from`, тегов не трогает, испорченные и
  противоречивые теги остаются). Различаются — `PUT …/tags` с версией основы; семейство, которого нет в настройках,
  удаляется. `options.versionToCheck` проверяет только запись элемента; `isNeedAnnouncement` и `signal` действуют на
  обе записи.
- **Поле не задано** — настройки не меняются. Проекция (`service.behaviorSettings`, `resource.behaviorSettings`)
  заполняет поле только при массиве `tags` в ответе: ответ без тегов (поиск, вложенные модели) поля не несёт — теги
  неизвестны, а не пусты, и такой снимок в `update` настройки не трогает.
- **Результат** — ответ записи элемента с итоговыми `tags` и `behaviorSettings` и `meta.version` из ответа записи
  тегов: следующая запись с `versionToCheck` не получит конфликт.
- **Частичный успех.** Две записи — не транзакция. Сбой второй записи (в том числе GET основы и её проверка)
  отклоняет промис с `operation` метода (`ServicesCreate`, `ServicesUpdate`, `ResourcesCreate`, `ResourcesUpdate`),
  категорией сбоя, как у `updateBehaviorSettings` (`VersionConflict`, `AccessDenied`, `InsufficientData`, …), и
  `effects` `ItemWriteEffectStep.WriteItem: Applied` (ID записанного элемента — в `itemId` шага) +
  `WriteBehaviorSettings: NotApplied` (запрос не отправлен или сервер доказуемо отказал) или `Unknown` (отправлен,
  ответа нет). ID — в шаге, а не в `detail`: `detail` ошибки сессии из `getAccessToken` (`AuthSession`) сохраняется —
  по нему распознаётся причина (например, повторный вход), а её `effects` (шаги сессии) идут перед шагами записи.
  Хост не создаёт элемент повторно: перечитывает настройки `getBehaviorSettings` и дописывает их
  `updateBehaviorSettings` с прочитанной версией.

Для сопровождающих: JSDoc `create` / `update` услуги и ресурса намеренно повторяет этот раздел — хост видит его в
IDE без перехода в документацию. Меняя правила второй записи, правьте все четыре JSDoc, этот раздел и CHANGELOG.

## Чтение тегов: испорченные и несколько значений

Один испорченный тег не выключает настройку (кроме срока ссылки оплаты, см. таблицу): он пропускается и описывается в `problems[]` с `InvalidValue`, а поле
читается из корректных тегов того же семейства (нет корректных — поля нет). Несколько корректных значений сводятся по
смыслу настройки, порядок тегов результат не выбирает:

| Поле | Корректное значение | Несколько значений |
| --- | --- | --- |
| `disableCancelMyParticipationBeforeMinutes` | целое со знаком в пределах int32 (0 и отрицательные), пробелы по краям допустимы — как `int.TryParse` сервера | наибольшее (как сервер) |
| `disableUpdateOrderTimeBeforeMinutes`, `marginTimeSec` (услуга и ресурс) | положительное целое | наибольшее |
| `autoStartNotificationDelaySeconds` | положительное целое | наименьшее |
| `paymentLinkLifetimeSeconds` | положительное целое в пределах int32; имя тега `:payment_redirect_timeout_sec` — только с точным регистром, как сравнивает сервер (тег другого регистра — обычный) | конфликт `AmbiguousValue`; испорченный тег рядом с корректным — значения нет (`InvalidValue`): сервер берёт первый тег и, если он испорчен, срок не меняет; порядок тегов хост не контролирует |
| `orderName`, `unavailableBookingMessage`, `discountPercentageFieldName` | непустая строка | конфликт `AmbiguousValue` |
| `timeZone` | имя зоны IANA, значение — каноническое имя | конфликт разных канонических зон |
| `lockId` (ресурс) | положительное целое | конфликт `AmbiguousValue` |
| `agreementItems` | номер > 0 и непустой текст / ссылка | конфликт только у своего номера: соглашение исключается |
| `hideMessengerConnectUi` | наличие тега | не конфликтует |

У поля может быть по одной проблеме каждого кода: `InvalidValue` (испорченные теги пропущены) и `AmbiguousValue`
(корректные значения противоречат друг другу, поля нет).

## Версия и запросы

SDK выполняет один GET и при изменении один `PUT {basePath}/{id}/tags`. Проверка версии включена всегда:
`versionToCheck` сверяется с прочитанной версией (не совпала — `VersionConflict` до PUT) и передаётся в PUT; без неё PUT
проверяет версию своего GET — изменение элемента между чтением и записью сервер отклоняет. No-op (итог равен
прочитанному множеству тегов) выполняет только GET. После PUT SDK не читает повторно: `settings` — записанный итог,
`version` — из ответа записи.

`profileId` и `securityToken` — только контекст GET; PUT принимает лишь `versionToCheck` и `isNeedAnnouncement` (без
опции не передаётся). Доступ проверяется SDK по `Full` и явно известному `SetItemTags`, а затем сервером заново.

## Внутреннее хранение

Теги, aliases и маршруты принадлежат SDK, потребителю их обрабатывать не нужно. Сервер не гарантирует порядок строк и схлопывает одинаковые дубли. Сохранность определяется множеством точных строк с учётом регистра. Разные aliases и разные значения не являются одинаковыми дублями. Канонизация выбранного семейства может требовать записи при неизменном логическом значении.

Нетронутые семейства и посторонние строки не нормализуются. Чтение не выбирает значение по порядку: InvalidValue/AmbiguousValue в problems содержит только имя поля (`path`) и причину (`code`), без исходного тега. Непустой problems означает, что settings не являются полным снимком для восстановления. Patch другого семейства разрешён. `service.behaviorSettings` и `resource.behaviorSettings` читаются тем же разборщиком, что и `getBehaviorSettings`.

Ограничения хранения (количество, длина, допустимые символы и разделители) проверяет сервер. SDK не дублирует эти правила. Безопасные HTTP-метаданные доступны в http, исходные cause/body/URL — только через getSensitiveDetails().

## Ошибки и неопределённость

`TorrowSdkError.category` сообщает вид отказа; `detail` с domain=BehaviorSettings не дублирует категорию полем reason. Конфликт обрабатывается по category=VersionConflict. Request NotStarted/Started относится к конкретному fetch и не доказывает доставку.

Запись сообщает собственные operation/failureAt и один effect Remote/Write: NotApplied при отказе до PUT или доказанном CAS, Unknown после отправки без подтверждения (в том числе ответ без своего id и версии). Обычный HTTP-отказ сохраняет HTTP-категорию и Unknown. Чтение effects не содержит.

Для обычной диагностики используйте error.toJSON(): он исключает body/cause/URL. getSensitiveDetails() вызывайте только явно в защищённой диагностике. Не выводите Authorization, тела или гостевые URL.

Самостоятельный GET после неизвестного PUT не доказывает, что именно этот запрос записал данные. SDK не выполняет rollback, retry, логирование, telemetry или auth recovery.
