# B5 · Contact card

Анонимная карточка контакта по query `?id=<contactId>` (опционально `securityToken` — guest на `get`, не Bearer).

## Запуск

Из корня репозитория:

```bash
npm --prefix examples/browser install
npm --prefix examples/browser run dev
```

Открой:

```
http://localhost:5173/contact-card/?id=aae6103ea6307d03140ccb70001ccd5eb
```

Клиент: гостевой `new TorrowClient({ baseUrl: window.location.origin })` + Vite proxy `/api` → Torrow. Bearer / OTP в этом примере нет.

## Исходники

| Файл | Роль |
|------|------|
| [`index.html`](./index.html) | Разметка + стили |
| [`../src/contact-card/main.ts`](../src/contact-card/main.ts) | Логика |
| [`../README.md`](../README.md) | CORS / proxy / secrets |
