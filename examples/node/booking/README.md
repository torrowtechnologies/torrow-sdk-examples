# Запись на услугу (`booking`)

Один предмет — запись/заказ на услугу; два способа исполнения одной `DemoBookingPlan`:

| Папка | SDK-путь | Helper |
| --- | --- | --- |
| [`via-order-api/`](via-order-api/) | `services.createOrder` + check-in/resources | [`../_shared/book-via-order-api.ts`](../_shared/book-via-order-api.ts) |
| [`via-wizard/`](via-wizard/) | `client.bookings` (start → next → create) | [`../_shared/book-via-wizard.ts`](../_shared/book-via-wizard.ts) |

Общий fixture: [`../_shared/demo-service.ts`](../_shared/demo-service.ts) +
[`../_shared/demo-service-specs/`](../_shared/demo-service-specs/).
Парные сценарии (один spec/plan): `via-order-api/<name>.ts` ↔ `via-wizard/<name>.ts`.
Дополнительно только в wizard: `init-gate-blocked`, `salon-reschedule`, `guest-estimate`, `admin-without-crm`, `admin-with-crm`.
