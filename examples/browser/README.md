# Browser examples

Vite-примеры для **виджетов / SPA** на `@torrow/sdk-client`, `@torrow/sdk-auth` и (B5) `@torrow/sdk-brand-assets`.

| # | Сценарий | URL |
|---|----------|-----|
| **B1** | Lit Web Component: услуга → `getCheckInSchedule(FreeTimeSlots)` → `createOrder` | `/booking-widget/` |
| **B2** | Guest order + `paymentUrl` по `securityToken` | `/guest-order/` |
| **B3** | SPA OTP: `loginWithOtp` + `LocalStorageTokenStorage`; выбор страны (`listAccountCountries`, поиск, предвыбор по локали) → регион учётной записи | `/spa-auth/` |
| **B4** | Прокси на своём домене (CORS) | этот README + `vite.config.ts` |
| **B5** | Contact card: anonymous `?id=` → about-UI | `/contact-card/` |

Node-зеркала тех же цепочек: `examples/node/booking/via-order-api/*`, `examples/node/auth/functional/login.ts`. Мастер записи — `docs/guides/booking-wizard.md`; цепочка гостевого заказа — «Виджет записи / гостевой заказ» в `docs/agents/capability-map.md`.

## Запуск

Из корня репозитория:

```bash
npm --prefix examples/browser install
npm --prefix examples/browser run dev
```

Открой `http://localhost:5173/`. Опционально `TORROW_PROXY_TARGET` в корневом `.env` (иначе `https://torrow.net`).

Проверка бандла без Node-only deps:

```bash
npm --prefix examples/browser run build
```

Проверка TypeScript и тестов виджета:

```bash
npm --prefix examples/browser run typecheck
npm --prefix examples/browser test
```

## B1: Lit Web Component

`booking-widget` — канонический расширяемый виджет. UI реализован на Lit, а вызовы SDK и
переходы состояний вынесены в независимый `booking-controller.ts`. Остальные страницы
остаются на Vanilla TypeScript как минимальные рецепты SDK.

Виджет получает выбираемые свободные интервалы через
`services.getCheckInSchedule(..., { type: CheckInScheduleType.FreeTimeSlots })`. Не заменяй этот вызов на
`getTimetable`: тот возвращает `TimetableCase[]` — события/заказы и занятость, а не
рассчитанные свободные окна услуги. Выбранные `from`/`to` передаются в
`CreateOrderReq.orderInfo.timePeriod`.

Production-сборка создаёт стабильный entry `dist/torrow-booking-widget.js`. Размещай весь
каталог `dist`, поскольку entry импортирует общие chunks SDK относительно себя:

- `torrow-booking-widget.js`: 25 КБ minified / 9 КБ gzip;
- общий chunk SDK: 641 КБ minified / 158 КБ gzip;
- начальная JS-загрузка виджета: около 168 КБ gzip, без React/Vue runtime.

Размеры зафиксированы для текущей production-сборки и служат ориентиром, а не жёстким budget.

```html
<script type="module" src="/widgets/torrow-booking-widget.js"></script>
<torrow-booking-widget
  service-id="public-service-id"
  api-base-url="https://example.com"
></torrow-booking-widget>
```

### Контракт элемента

| API | Назначение |
|-----|------------|
| `service-id` | Обязательный id публичной услуги; изменение перезапускает загрузку |
| `api-base-url` | Опциональный origin с прокси к API Torrow; по умолчанию `window.location.origin` |
| `torrow-order-created` | Bubbling/composed `CustomEvent`; `detail` содержит `order` и `guestOrderHref` |
| `torrow-error` | Bubbling/composed `CustomEvent`; `detail` содержит этап `load`/`book` и ошибку |

Доступная настройка без проникновения в Shadow DOM:

```css
torrow-booking-widget {
  --torrow-widget-accent: #6750a4;
  --torrow-widget-surface: #fff;
  --torrow-widget-text: #202124;
  --torrow-widget-border: #dadce0;
  --torrow-widget-radius: 16px;
  --torrow-widget-font: Inter, system-ui, sans-serif;
}
```

В React тот же элемент подключается без React-адаптера:

```tsx
import "/widgets/torrow-booking-widget.js";

export function Booking() {
  return <torrow-booking-widget service-id="public-service-id" />;
}
```

Для строгой TSX-проверки приложение-хост добавляет `torrow-booking-widget` в свой
`JSX.IntrinsicElements`; runtime-обёртка не требуется.

## CORS и прокси на своём домене (B4)

Сервер Torrow принимает запросы браузера только со страниц сайтов Torrow. Со страницы на другом домене браузер запрос
не пропустит, пока сервер не разрешит этот сайт. До этого нужен прокси на домене страницы:

- страница обращается к своему сайту: `baseUrl: window.location.origin`;
- сервер сайта передаёт запросы `/api` на `https://torrow.net`.

В примерах прокси — это Vite (`vite.config.ts`), и в режиме разработки, и в `preview`. На рабочем сайте то же правило
задайте в веб-сервере (nginx, Caddy, правило хостинга). Мобильным приложениям с нативными HTTP-запросами прокси не
нужен: CORS проверяет только браузер.

Shadow DOM изолирует разметку и стили, но **не решает CORS**. Для production есть два
режима доставки:

- Web Component — на сайте хоста настроен прокси, либо `api-base-url` указывает на ваш сервер, который разрешает этот
  сайт и передаёт запросы Torrow;
- hosted iframe — виджет размещён на контролируемом origin, если нужна вставка на произвольные
  сайты. Обмен с хостом тогда проектируется отдельно через ограниченный `postMessage`-контракт.

```ts
// vite.config.ts (упрощённо)
server: {
  proxy: {
    "/api": { target: "https://torrow.net", changeOrigin: true, secure: true },
  },
}

// в виджете
new TorrowClient({ baseUrl: window.location.origin });
```

## Ключ разработчика и токены в странице

| Что | Можно ли в HTML/JS страницы |
|-----|-----------------------------|
| Собственный ключ разработчика (`appCredentials`) | Да. Секрет увидит любой посетитель: ключ обозначает продукт, а не защищает его |
| Токены пользователя (access, refresh), ключ API `tk_…` | Нет. Токены страница получает при входе пользователя и держит в `TokenStorage` |

**B3** работает на встроенном ключе SDK. До выпуска продукта получите собственный — он бесплатный, порядок в
[руководстве по авторизации](../../docs/guides/auth.md#ключ-разработчика) — и подставьте его в константу
`appCredentials` файла `src/spa-auth/main.ts`. Чтобы скрыть секрет, оставьте константу пустой, а ключ подставляйте на
своём прокси: он заменяет заголовок `Authorization` в запросах `/api/v1/auth/*`.

Публичная запись (**B1**, **B2**) идёт без входа и ключ не передаёт: **анонимный** клиент, а после `createOrder` —
гостевой **`securityToken`** в опциях `cases.get` (не Bearer).

Если пользователя уже вошёл ваш сервер, он отдаёт странице токены, и страница открывает сессию через
`TorrowAuth.fromTokens` + `LocalStorageTokenStorage`.

## Условия Torrow для пользователей

Продукт на SDK до начала работы сообщает пользователю, что использует сервис Torrow, и даёт ссылку на
[пользовательское соглашение](https://info.torrow.net/useragreement) — так требует лицензия SDK. Каждый пример
показывает такую ссылку: сохраните её, когда копируете страницу или виджет.

## Storage

| Среда | TokenStorage |
|-------|--------------|
| Browser / виджет | `LocalStorageTokenStorage` |
| Node examples | `FileTokenStorage` |

`FileTokenStorage` — только **`@torrow/sdk-auth/node`** (тянет `node:fs`); в browser-импортах главный вход `@torrow/sdk-auth`.

## Чего нет в SDK

Страницы вызывают методы фасадов сами. Готовых компонентов интерфейса — кнопок, календаря — в SDK нет.
