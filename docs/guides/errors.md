# Ошибки SDK: `TorrowSdkError`

Руководство для приложений. Отказ в доступе к элементу — [item-access-errors.md](item-access-errors.md).

## Одна модель ошибки

Любой отказ публичного метода фасада — `TorrowSdkError`, переданный через возвращённый Promise. Синхронных
исключений у асинхронных методов нет; ошибки сборщиков (`ServiceBuilder`, `ResourceBuilder`, пресеты) тоже
`TorrowSdkError` с категорией `InvalidInput`.

| Поле | Смысл |
| --- | --- |
| `category` | `TorrowSdkErrorCategory` — по нему строится общая обработка |
| `operation` | `TorrowSdkOperation`, путь вызова: `contacts.get`, `bookings.next` |
| `message` | `Torrow SDK: <category> <status> <serverError.name> (<operation>)` — безопасно для журнала |
| `http` | `status`, `apiErrorName` (`ApiErrorName`), `apiCode`, `requestId`, `traceIdentifier` |
| `serverError` | ответ сервера на отказ (`TorrowServerError`): `code`, `name`, локализованный `message`, `systemMessage`, `parameters`, `innerError`, `traceUrl`; иной формат тела — `rawText` |
| `problems` | ошибки входных данных: `{ code, path?, message }[]` |
| `request` | `NotStarted` / `Started` — начат ли `fetch` (не доказывает доставку) |
| `detail` | предметное уточнение: `detail.domain` и необязательная `detail.reason` |
| `failureAt`, `effects` | у составных операций: стадия отказа и описанные изменения (`Applied`, `NotApplied`, `Unknown`) |
| `publicMessage` | необязательное короткое пояснение для человека или ИИ-клиента |

## Категории

Известное имя ошибки сервера определяет категорию первым (`VALIDATION_FAILED` и `WRONG_OBJECT_TYPE` → `InvalidInput`,
`OBJECT_NOT_FOUND` и `OBJ_OBJECT_NOT_FOUND` → `NotFound`, `ITEM_IS_READONLY` (элемент удалён) → `InvalidState`,
`TOKEN_REQUEST_VALIDATION_ERROR` и `ACCOUNT_DELETED` → `AuthenticationRequired`, имя и код CAS-отказа →
`VersionConflict`). Затем статус HTTP:

| HTTP | Категория |
| --- | --- |
| 401 | `AuthenticationRequired` |
| 403 | `AccessDenied` |
| 404 | `NotFound` |
| 409 | `Conflict` |
| 429 | `RateLimited` |
| 5xx | `ServerFailure` |
| прочие | `HttpFailure` |

Без ответа сервера: `TransportFailure`, `Timeout` (истёк `timeoutMs` клиента), `Cancelled` (сигнал вызывающего).
Ответ не той формы — `InvalidResponse`.

## Обработка

```ts
import { TorrowClient, TorrowSdkError, TorrowSdkErrorCategory } from "@torrow/sdk-client";

const client = new TorrowClient({ getAccessToken: async () => process.env.TORROW_ACCESS_TOKEN });

try {
  await client.notes.get("<id заметки>");
} catch (error) {
  if (!(error instanceof TorrowSdkError)) {
    throw error;
  }
  switch (error.category) {
    case TorrowSdkErrorCategory.AuthenticationRequired:
      // Нужен вход: TorrowAuth.loginWithOtp или новый токен хоста.
      break;
    case TorrowSdkErrorCategory.AccessDenied:
      // Нет прав. Не обновлять токен и не повторять запрос.
      break;
    case TorrowSdkErrorCategory.NotFound:
      break;
    default:
      console.error(error.message, error.serverError?.message);
  }
}
```

- 429 (`RateLimited`) и повторы — решение приложения: в SDK нет retry.
- Ошибка не разрешает автоматический повтор записи. После `effects` с `Unknown` прочитайте состояние, прежде чем
  писать снова.
- Отсутствие `effects` значит лишь, что описание не предоставлено, а не что изменений не было.
- Состояние одного шага — `error.getEffectState(step)`: `Applied`, `NotApplied`, `Unknown` или `undefined`, если
  шага нет. Например, отказ создания заказа: `error.getEffectState(PaymentProviderEffectStep.CreateOrder)` —
  `NotApplied` (заказа нет, можно выбрать другое время) или `Unknown` (сначала проверьте заказы пользователя).
- `Conflict` сам по себе не доказывает, что ничего не записано: при создании заказа сервер находит нехватку мест и
  близкую запись клиента (`ApiErrorName.MaxNumberOfConsumers`, `ConsumerCaseTooClose`) уже после записи заказа, и только
  `CreateOrder: NotApplied` говорит, что заказа нет. Исход — в `effects`; если их нет, перечитайте данные. Исключение —
  отказы при переносе и возврате заказа в работу из следующего пункта: они и без `effects` означают, что заказ прежний.
- При изменении заказа (`bookings.changeOrder`, `services.updateOrder`, `updateOrderInfo`) и возврате отменённого или
  отклонённого в работу (`cases.planCase`, `takeInWork`, `returnToVerification`) отказы из-за занятого времени, ресурса,
  близкой записи и другой стоимости (`ApiErrorName.OrderPriceChangeForbidden`) приходят до изменений: заказ прежний,
  перечитывать его не нужно.
- Ресурс не привязан к услуге (`ApiErrorName.ResourceNotLinkedToService`, `InvalidInput`) — отказ расписаний, создания и
  изменения заказа. Повтор и другое время не помогут: нужен другой ресурс или привязка ресурса к услуге
  (`resources.upsertServiceLink`). Заказ не создан
  или не изменён. Id непривязанных ресурсов для менеджера — `serverError.parameters.resource_id_list`, готовый текст —
  `serverError.message` (в `bookings.changeOrder` — `publicMessage`).
- `request` описывает запрос, который отказал, — в составном методе это может быть чтение. Отправлялась ли запись,
  говорит стадия `failureAt`. У `bookings.create`, `changeOrder` и `cancel` она есть всегда: `error.failureAt ===
  BookingFailureAt.BeforeWrite` — запись не отправлялась
  ([исход отказа](booking-wizard.md#исход-отказа-create-changeorder-и-cancel)).

## Лимит элементов тарифа

Тариф ограничивает число элементов каждого типа у пользователя. На пределе `create` элемента и `saveToMindMap`
отказывают с категорией `InvalidState` и именем `ApiErrorName.MaxNumberOfPersonalItems`. Сервер проверяет лимит до
записи, поэтому ничего не создано. Повтор не поможет: место освобождает удаление ненужных элементов.
`serverError.message` — готовый текст для пользователя.

```ts
import { ApiErrorName, TorrowSdkError } from "@torrow/sdk-client";

/** Текст для пользователя, если достигнут лимит тарифа; иначе `undefined`. */
export function itemLimitMessage(error: unknown): string | undefined {
  if (error instanceof TorrowSdkError && error.http?.apiErrorName === ApiErrorName.MaxNumberOfPersonalItems) {
    return error.serverError?.message ?? "Достигнут лимит элементов тарифа: удалите ненужные и повторите.";
  }

  return undefined;
}
```

`serverError.parameters.number` — сколько элементов у пользователя сейчас, а не предел тарифа: после перехода на меньший
тариф их может быть больше предела.

`grantAccess` обрабатывает профили по одному и при лимите **не отказывает**: ответ успешный, а профили, которым доступ
не выдан, лежат в `failedToParticipate`. Проверяйте этот список после каждого вызова: у лимита
`torrowError.name === ApiErrorName.MaxNumberOfPersonalItems`.

## Безопасная диагностика

`message`, `toJSON()`, разворот объекта и стандартный вывод консоли содержат только безопасные сведения. Исходная
`cause`, полное разобранное тело ответа, полный `url` и `cleanup` входа по коду доступны только через
`getSensitiveDetails()` — этот объект не журналируйте.

`serverError` не секретен и входит в `toJSON()`; строки обрезаются до 4096 UTF-16 единиц. Его нет у сбоев
транспорта, отмены, локальной проверки и ответов presigned-хранилища. В составной операции он относится к
запросу, который отказал (например, предварительному GET) — стадию определяйте по `failureAt`/`effects`.

## `publicMessage`

Необязательная строка до 512 UTF-16 единиц для показа человеку: `error.publicMessage ?? "Не удалось выполнить
операцию."`. Восемь методов `patch` элементов дают короткие русские пояснения из шаблонов SDK; прочие методы могут
не давать. Текст не является стабильным машинным кодом: решения принимайте по `category` и `effects`.
`withContext({})` сохраняет пояснение, `withContext({ publicMessage: undefined })` удаляет, строка заменяет.
