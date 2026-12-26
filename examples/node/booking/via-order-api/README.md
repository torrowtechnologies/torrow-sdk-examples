# Примеры создания заказов на услуги

Сквозные Node.js-сценарии: пример создаёт временную услугу через
`createDemoService(spec)`, записывает через `bookViaOrderApi(plan)`,
проверяет результат и удаляет данные через `deleteDemoService`.

Общие типы и materialize — [`../../_shared/demo-service.ts`](../../_shared/demo-service.ts);
спеки — [`../../_shared/demo-service-specs/`](../../_shared/demo-service-specs/);
запись order API — [`../../_shared/book-via-order-api.ts`](../../_shared/book-via-order-api.ts).

Тот же `salonSpec` / `salonBookingPlan` — парный wizard-пример
[`../via-wizard/salon.ts`](../via-wizard/salon.ts).

## Запуск

Нужна авторизованная сессия и хотя бы один профиль пользователя.
Настройка: [`../../_shared/README.md`](../../_shared/README.md). Из корня репозитория:

```powershell
npx tsx --env-file=.env examples/node/booking/via-order-api/salon.ts
```

Вместо `salon.ts` можно указать любой пример из
таблицы ниже. Имена услуги и ресурсов получают уникальный суффикс запуска.
`finally` удаляет заказы, ресурсы и услугу даже после ошибки проверки.

Сценарии работают с реальным API. Не используйте production-профиль, если
создание тестовых заказов на нём нежелательно.

## Поток

```ts
const created = await createDemoService(client, salonSpec, { runId: String(Date.now()) });
const order = await bookViaOrderApi(client, created, salonBookingPlan);
await expectOverlapRejected(client, created, salonBookingPlan);
await deleteDemoService(client, created, { caseIds });
```

Verify-helpers (`expectOverlapRejected`, `replaceResourceInPlan`, sale quantity,
availability) вызываются из entrypoint явно — не через флаги в spec.

## Пять вариантов записи

В REST API нет отдельного поля `serviceType`. `ServiceBuilder.withType` переводит
публичный `ServiceType` в согласованный набор `sessionDurationProperties`, а
`getServiceType` выполняет обратную проверку прочитанной услуги.

| Вариант | `ServiceType` | Выбор времени | Управление состоянием | Пример |
| --- | --- | --- | --- | --- |
| Заявка | `Appeal` | Время не выбирается | Ручное | [`appeal.ts`](appeal.ts) |
| Запись на время | `RegisterOnTime` | Клиент выбирает начало, длительность вычисляется | Автоматическое | [`salon.ts`](salon.ts) |
| Заказ на время | `OrderOnTime` | Клиент выбирает начало, длительность вычисляется | Ручное | [`electrician.ts`](electrician.ts) |
| Аренда | `Rent` | Клиент выбирает начало и окончание | Ручное | [`rent-office.ts`](rent-office.ts) |
| Авто-аренда | `AutoRent` | Клиент выбирает начало и окончание | Автоматическое | [`auto-rent-coworking.ts`](auto-rent-coworking.ts) |

`AutoRent` означает автоматическое управление состоянием аренды, а не
обязательно аренду автомобиля.

## Дата или дата и время

Тип услуги и точность шага времени — независимые настройки. Поле
`sessionDurationProperties.sessionPrecisionType` определяет, какие значения
выбирает пользователь:

| Точность | Обычная запись (`Sum`) | Аренда (`Custom`) | Пример |
| --- | --- | --- | --- |
| `Date` | Одна календарная дата, UI-режим `selectDateBegin` | Диапазон дат без времени, UI-режим `selectDateRange` | Экскурсия на дату; посуточная аренда коттеджа |
| `DateTime` | Дата и точное время начала, UI-режим `selectTimeBegin` | Дата и время начала/окончания, UI-режим `selectTimeBegin` | Экскурсия на время; почасовая аренда офиса |

Настройка передаётся в preset вместе с типом услуги:

```ts
ServiceBuilder.create(service).withType(ServiceType.Rent, {
  sessionPrecisionType: SessionPrecisionType.Date,
});
```

В HTTP-запросе границы по-прежнему представлены ISO-датами. При `Date` время
не является пользовательским выбором; примеры используют полночь UTC, чтобы
календарный день не сдвинулся при сериализации.

## Каталог сквозных сценариев

| Пример | Ситуация | Шаги заказа | Ресурсы и основные проверки |
| --- | --- | --- | --- |
| [`appeal.ts`](appeal.ts) | Заявка на ремонт, время согласуется позже | Нет шагов времени и ресурсов | Заказ без `timePeriod` и `resourceList` |
| [`salon.ts`](salon.ts) | Запись на стрижку к одному из мастеров | Вид стрижки → мастер → время | `Specification` + два `Rent`; overlap, alt→ivan, quota, availability; парный [`../via-wizard/salon.ts`](../via-wizard/salon.ts) |
| [`personal-master.ts`](personal-master.ts) | Персональный мастер принимает одного клиента | Вид стрижки → время | `Specification`; `orderQuote: 1` |
| [`electrician.ts`](electrician.ts) | Выезд электрика с ручным ведением заказа | Вид работ → время → специалист | `Specification` + `Rent`; overlap |
| [`excursion-date.ts`](excursion-date.ts) | Экскурсия с выбором календарного дня | Дата | `RegisterOnTime` + `Date`; режим `selectDateBegin` |
| [`excursion-datetime.ts`](excursion-datetime.ts) | Двухчасовая экскурсия с точным началом | Дата и время | `RegisterOnTime` + `DateTime`; режим `selectTimeBegin` |
| [`rent-cottage.ts`](rent-cottage.ts) | Посуточная аренда коттеджа на три дня | Коттедж → даты | `Rent` + `Date`; `{ intervalDays: 3 }`, overlap, availability |
| [`rent-office.ts`](rent-office.ts) | Почасовая аренда переговорной на 90 минут | Помещение → дата и время | `Rent` + `DateTime`; `{ intervalMinutes: 90 }`, overlap, availability; пределы длины без мастера `bookingTimeRangeLimits(service)`: владелец — любая длина, гость — от 1 до 3 ч |
| [`auto-rent-coworking.ts`](auto-rent-coworking.ts) | Автоматическая аренда рабочего места | Время → рабочее место | `AutoRent`; `{ intervalMinutes: 120 }`, overlap |
| [`goods.ts`](goods.ts) | Заказ нескольких товаров с доставкой | Товары → время | `Sale`; amounts в plan, sale quantity |
| [`rent-office-equipment.ts`](rent-office-equipment.ts) | Переговорная с совместимым проектором | Помещение → оборудование → время | Две группы `Rent`; `requiresResourceKey`, overlap |
| [`salon-payment.ts`](salon-payment.ts) | Запись с оплатой наличными | Вид → мастер → время → оплата | `Payment` + cash; без реального списания |
| [`salon-payment-confirm.ts`](salon-payment-confirm.ts) | Владелец принимает наличные, затем оформляет возврат | Как `salon-payment.ts` | `cases.confirmPayment` → `Paid`, `cases.revokePaymentConfirmation` → `Waiting` |

## Матрица покрытия

| Сценарий | Тип услуги | Точность | Порядок шагов | Типы ресурсов | Особое покрытие |
| --- | --- | --- | --- | --- | --- |
| Ремонт | `Appeal` | — | Без шагов | — | Заказ без времени и ресурсов |
| Салон | `RegisterOnTime` | `DateTime` | `Resource → Resource → Time` | `Specification`, `Rent` | Несколько мастеров, конфликт и квота услуги |
| Персональный мастер | `RegisterOnTime` | `DateTime` | `Resource → Time` | `Specification` | `orderQuote` без ресурса специалиста |
| Экскурсия на дату | `RegisterOnTime` | `Date` | `Time` | — | Выбор только календарной даты |
| Экскурсия на время | `RegisterOnTime` | `DateTime` | `Time` | — | Выбор даты и точного времени |
| Электрик | `OrderOnTime` | `DateTime` | `Resource → Time → Resource` | `Specification`, `Rent` | Ручное состояние, ресурс после времени |
| Коттедж | `Rent` | `Date` | `Resource → Time` | `Rent` | Посуточный диапазон дат |
| Переговорная | `Rent` | `DateTime` | `Resource → Time` | `Rent` | Почасовой интервал и тариф аренды |
| Коворкинг | `AutoRent` | `DateTime` | `Time → Resource` | `Rent` | Автоматическое состояние, время до ресурса |
| Магазин | `OrderOnTime` | `DateTime` | `Resource → Time` | `Sale` | Несколько позиций и количество товара |
| Переговорная с оборудованием | `Rent` | `DateTime` | `Resource → Resource → Time` | `Rent` | Зависимость второго ресурсного шага |
| Платный салон | `RegisterOnTime` | `DateTime` | `Resource → Resource → Time → Payment` | `Specification`, `Rent`, `Payment` | Группа оплаты и способ оплаты |

В совокупности примеры покрывают все пять публичных вариантов услуги, обе
точности шага времени, типы ресурсов `Specification` / `Rent` / `Sale` /
`Payment`, квоты, зависимые ресурсы и восстановление доступности после отмены.

Подробный выбор типа услуги, ресурса и порядка шагов:
[`../../../docs/guides/order-service-configuration.md`](../../../../docs/guides/order-service-configuration.md).

## Границы примеров

- Сценарий с оплатой создаёт способ оплаты и проверяет данные заказа, но не
  выполняет реальное списание денег.
- Онлайн-оплата Tinkoff через order API не показана: ссылка оплаты создаётся
  внутри `POST /api/v1/services/{id}/order` (check-in → `TicketHandler` →
  `TicketController.CreateTicket` → `PaymentsController.CreatePayment` → Tinkoff
  `Init`). Если Tinkoff отклоняет `Init` (выдуманный терминал — код 501; нет
  email или телефона клиента для чека — код 329), исключение доходит до
  `ServiceController.CreateOrder`. Заказ к этому моменту уже сохранён: сервер
  удаляет его компенсацией, подтверждает удаление в ответе и возвращает отказ
  оплаты. SDK распознаёт такой ответ в `services.createOrder` и
  `bookings.create` как `TorrowSdkError` домена `PaymentProvider` (`reason`,
  `providerCode`) с effect `CreateOrder: NotApplied`; без подтверждения (сбой
  удаления) — `Unknown`. Мастер записи вызывает тот же
  endpoint, но заказ с оплатой без контакта клиента отклоняет ещё до HTTP
  (`InvalidInput`), поэтому код 329 до него не доходит. Отказ провайдера (501) и
  отказ SDK показаны в
  [`../via-wizard/salon-payment-tinkoff.ts`](../via-wizard/salon-payment-tinkoff.ts).
- Сценарии проверяют только данные текущего запуска.
- Успешная статическая сборка подтверждает TypeScript-контракты; серверное
  поведение — только при реальном запуске с авторизованной сессией.
- `Custom` не относится к пяти готовым preset-вариантам. Для нестандартного
  сочетания свойств используйте `ServiceBuilder.withSessionDurationProperties`.
