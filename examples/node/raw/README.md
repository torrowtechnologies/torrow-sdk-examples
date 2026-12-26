# Raw examples

Низкий уровень SDK: **`client.raw.get` / `post` / `put` / `patch` / `delete`** — 1:1 REST по путям OpenAPI.
Путь задаётся шаблоном из схемы (`"/api/v1/notes/{torrowId}"`), значения параметров — в `path`; query, тело и тип
ответа выводятся из операции, дженерик не нужен. Конкретный путь вида `` `/api/v1/notes/${id}` `` не компилируется.

Сессия: [`../_shared/README.md`](../_shared/README.md). Запуск из корня: `npx tsx --env-file=.env examples/node/raw/<file>.ts`.

Env — **только** сессия/аутентификация. Идентификаторы и тела сущностей — константы в файле; id из ответа `create` / `post`.

## Методы / намерения

| Намерение | SDK | Пример |
|-----------|-----|--------|
| `raw.get` + query | `client.raw.get` | `raw-personal-list.ts` |
| `post` / `get` / `put` / `delete` | `client.raw.*` | `raw-client-verbs-demo.ts` (эфемерная заметка) |

## Antipatterns / non-goals

- Не клади path/body/id сущностей в `.env` (`TORROW_RAW_*` и т.п.).
- Mutating-примеры создают ephemeral-ресурс и удаляют **только его** id в `finally` — не `list()[0]`.
- **`RawClient.patch`** в примерах не вызываем: типичный item update — PUT; PATCH — доменные order-эндпоинты (`services.updateOrder*`), e2e здесь не дублируем.
- Prefer фасады доменов в продукте; `raw` — когда у домена нет фасадного метода.

Карта: [`docs/agents/capability-map.md`](../../../docs/agents/capability-map.md) (§ «Низкий уровень»).
