# Изменение карт лояльности (patch)

> Номер назначает сервер; `cardNumber` в PUT deprecated
> и игнорируется, SDK update/patch исключают его из PUT. Исторический null читается.
> Fields-пример меняет восемь полей и проверяет сохранность read-номера.

Запуск из корня репозитория с корневым `.env` и стандартной auth-сессией. Примеры используют только публичные package entrypoints,
не читают TORROW_BASE_URL и работают с обычным default сервером Torrow.
Subject IDs, программа, карты, контакты и файлы создаются внутри сценариев.
Запускать последовательно: auth helpers используют один файл сессии.

```powershell
node --env-file=.env --import tsx examples/node/item-loyalty-cards/loyalty-cards-patch.ts
node --env-file=.env --import tsx examples/node/item-loyalty-cards/loyalty-cards-patch-fields.ts
node --env-file=.env --import tsx examples/node/item-loyalty-cards/loyalty-cards-patch-images.ts
node --env-file=.env --import tsx examples/node/item-loyalty-cards/loyalty-cards-patch-cas.ts
node --env-file=.env --import tsx examples/node/item-loyalty-cards/loyalty-cards-update-server-owned-number.ts
```

| Пример | Что проверяет | Live 2026-10-19 | Live 2026-10-20 |
| --- | --- | --- | --- |
| patch | Multi-field, nested replacement, no-op, stale version, clear/readback | PASS | PASS |
| patch-fields | Восемь root-ключей, сохранность серверного номера, отдельный readback каждого nullable clear; referrals только пустой список без фиктивных ID | Исторический вариант: девять полей и пять clear шагов PASS; cardNumber:null FAIL | PASS: восемь полей, сохранность номера и все пять clear |
| patch-images | Реальные metadata/bytes, шаблон и A/B/C, own/program avatar, unrelated patch, rename, замена/clear картинки и удаление подписки | До замены PASS; замена A повреждает template/B/C — FAIL | PASS до конца, общий ID template/A/B/C сохранился после замены A |
| patch-cas | Барьер двух реальных GET, два PUT одной версии, один ACK и один серверный conflict; winner readback и bytes | PASS: 2 PUT v1, ACK v2, conflict 211261 | PASS: 2 PUT v1, ACK v2, conflict 211261 |
| update-server-owned-number | Три raw CAS PUT: другой номер/null/omission; изменение FullName, сохранность номера, Contact и системы в ACK/GET | — | PASS: v2/v3/v4, cleanup OK |

Последняя строка `… — OK` и exit code 0 означают успешные assertions и cleanup.
После known assertion failure сценарии очищают свои данные, сохраняя исходный FAIL.
Удаление карт и Contact выпуска выполняется отдельно; программа удаляется последней.
После Unknown write или неподтверждённого выпуска/удаления сценарий выводит известные
ID и останавливается без слепого retry/delete. Дальнейшая сверка и очистка —
отдельные действия, а не автоматический повтор сломанного PUT.

CAS-барьер находится в приложении, не в SDK: реальные GET responses удерживаются
до получения обоих снимков, тело ответов не подменяется. В evidence попадают только
версии и безопасные результаты; Authorization/signed URLs не выводятся. Близкий
срок подписки в CAS fixture не задаётся, чтобы уведомление не стало третьим writer.
ACK проверяется как v+1; последующий GET может быть новее ACK из-за системных записей.

`loyalty-cards-update-server-owned-number.ts` отдельно проверяет deprecated вход
через raw: другой fullNumber с исходным sequenceNumber, null и отсутствие ключа.
Каждый полный CAS PUT меняет FullName держателя; ACK и независимый GET должны
подтвердить это изменение и сохранение номера, Contact и программы. Снимок перед
каждым PUT свежий, остальные поля сохраняются. Сам номер в evidence не выводится.
Этот сценарий не создаёт legacy null-карту: для неё нужен серверный storage fixture.

Images fixture не требует равенства File IDs шаблона и карт: backend вправе
создавать собственные копии. Требуется сохранность каждого фактически выданного ID
и байтов после изменения другой карты. На прогоне 2026-10-19 общий ID терялся;
на прогоне 2026-10-20 общий ID сохранил metadata и bytes после замены A.

Все четыре примера повторены 2026-10-20 на новых временных данных.
Images дошёл до clear/remove/own-avatar и подтвердил все шаги.
Обновлённый fields меняет восемь разрешённых полей и подтверждает сохранение
номера. Явный cardNumber в SDK patch отклоняется локально как неподдерживаемое поле;
совместимый PUT с cardNumber через raw проверен новым примером: object/null/omission
игнорируются сервером, исходный номер сохраняется в ACK и независимом GET.
Legacy null покрывается контролируемым серверным fixture: публичный PUT больше
не задаёт номер. Исторические FAIL сохраняются как evidence исходных ошибок.

Публичные примеры не раскрывают внутренние ProcessingParameters, lifecycle
выполнения queue и fault compensation. Эти гарантии требуют серверных тестов;
данные примеры не объявляют их проверенными одним успешным запросом.
