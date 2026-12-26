# Интеграции услуг

Для draft используйте `WebHookIntegrationForCreateOrUpdate`,
`ExternalCalendarIntegrationForCreateOrUpdate` или `VideoTelephonyIntegrationForCreateOrUpdate`:
укажите имя, предметные параметры и события/RID. `integrationType` и `discriminator`
не нужны: `create/update` определяют ветвь по `integrationParameters.url`,
`externalCalendars` или `videoTelephony` и добавляют обе метки в копию DTO.
Повреждённые/неполные/смешанные формы отклоняются с безопасным `InvalidInput` до HTTP.
Модели ответа содержат обе метки, id/meta и точные параметры. Прочитанный полный
снимок можно напрямую передать в `update` с CAS: удалять технические поля не требуется.

`webhook-integration-crud.ts` самостоятельно создаёт услугу и WebHook-конфигурацию,
привязывает её, меняет URL полным снимком с CAS, проверяет независимым чтением и
очищает данные. Событие CreateOrder не вызывается: пример не создаёт заказов.
URL example.invalid и токены синтетические; запросы к webhook не выполняются.

```powershell
node --env-file=.env --import tsx examples/node/integration/webhook-integration-crud.ts
```

Авторизация — общий `_shared/session-otp-chain`, внешние предметные ID не нужны.
Вывод содержит ID созданных объектов и подтверждения readback/очистки, без URL.
После неизвестного POST без ID требуется ручной поиск по выведенному temporaryName;
SDK не может перечислить интеграции без известного списка integrationIds.
После ошибки записи известного ID выполняется чтение без повторной записи.
Ошибки сценария и очистки отмечаются отдельно, FAILED требует проверки выданных ID.

Сервер сохраняет логически удалённую интеграцию: очистка подтверждается через
`integrations.list({ integrationIds, includeDeleted: true })` и `meta.deleteState`
(`Marked`/`Deleted`). Активный list удалённого ID может вернуть HTTP 500, его нельзя
использовать как доказательство отсутствия объекта.

`wappi-api-token-update.ts` создаёт две услуги с одной общей WebHook-интеграцией.
Синтетические токены заданы в коде; только настройки сессии берутся из env.
Пример проверяет preview, несовпадение старого токена, OLD=undefined, ошибку пустого
OLD, отбор Wappi-ссылок и дубликаты apiToken. Затем один CAS PUT заменяет только
значение apiToken с сохранением остальных байтов URL; независимое чтение проверяет
имя, discriminator, события/RID и соседние поля. При обходе второй услуги новый
токен даёт no-op без повторного PUT. Счётчик целевых update и readback подтверждают
отсутствие записи в preview/mismatch/no-op.

```powershell
node --env-file=.env --import tsx examples/node/integration/wappi-api-token-update.ts
```

Сценарий не импортирует node-tools и не вызывает Wappi: он подписывает интеграцию
на CreateOrder, но не создаёт заказов. Перед удалением интеграции обе услуги
отвязываются с readback. Tombstone подтверждает удаление конфигурации и услуг.
Итог `wappi-api-token-update — OK` появляется только после всех проверок и очистки.

## Календарь и видеосвязь

`external-calendar-integration-crud.ts` создаёт свою услугу, pending ExternalAuth
Google с purpose Calendar и конфигурацию с событием GetTimetable.
`video-telephony-integration-crud.ts` делает то же для Zoom, purpose Meeting и CreateOrder.
Каждый пример проверяет ExternalAuth, параметры/события/RID, привязку, CAS-изменение имени
с сохранностью соседних данных, отвязку и удаление конфигурации, ExternalAuth и услуги.

```powershell
node --env-file=.env --import tsx examples/node/integration/external-calendar-integration-crud.ts
node --env-file=.env --import tsx examples/node/integration/video-telephony-integration-crud.ts
```

OAuth URL не открывается и не печатается, OAuth не завершается. Расписание не читается,
заказы и встречи не создаются: подписанные события не запускаются. Сценарии демонстрируют
хранение и связи, а не работоспособность провайдеров. Серверный отказ создания ExternalAuth
блокирует live-приёмку; фиктивных ID и fallback на чужие авторизации нет. При неизвестном
POST без ID проверьте temporaryName вручную. Ошибка очистки останавливает удаление зависимостей;
выданные ID остаются в выводе. Успешный итог возможен только после контрольных чтений очистки.
