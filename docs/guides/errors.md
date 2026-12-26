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

Известное имя ошибки сервера определяет категорию первым (`VALIDATION_FAILED` → `InvalidInput`, имя и код
CAS-отказа → `VersionConflict`). Затем статус HTTP:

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
- `request` описывает запрос, который отказал, — в составном методе это может быть чтение. Отправлялась ли запись,
  говорит стадия `failureAt`. У `bookings.create`, `changeOrder` и `cancel` она есть всегда: `error.failureAt ===
  BookingFailureAt.BeforeWrite` — запись не отправлялась
  ([исход отказа](booking-wizard.md#исход-отказа-create-changeorder-и-cancel)).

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
