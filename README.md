# Примеры Torrow SDK

Примеры и руководства для разработчиков, которые создают приложения, виджеты и сервисы на платформе
[Torrow](https://info.torrow.net): вход пользователей, заметки, контакты, услуги, онлайн-запись. SDK для TypeScript и
JavaScript ставится из npm: [`@torrow/sdk-client`](https://www.npmjs.com/package/@torrow/sdk-client) — вызовы API,
[`@torrow/sdk-auth`](https://www.npmjs.com/package/@torrow/sdk-auth) — вход и сессия.

> **Примеры работают с настоящим сервисом `https://torrow.net` и создают в учётной записи реальные элементы.**
> Зарегистрируйте отдельную тестовую учётную запись и не запускайте примеры под рабочей. Пример удаляет созданное сам;
> если его прервать, элементы останутся, а их ID — в выводе.

## Первый запуск

Нужны Node.js 20.6 или новее и тестовая учётная запись на [torrow.net](https://torrow.net).

1. Установите зависимости и создайте файл настроек:

   ```bash
   npm install
   cp .env.example .env
   ```

2. Впишите в `.env` почту тестовой учётной записи: `TORROW_AUTH_ACCOUNT_NAME=…`.
3. Запустите пример:

   ```bash
   npx tsx --env-file=.env examples/node/item-notes/notes-crud.ts
   ```

Пример спросит код из письма, создаст заметку, прочитает, изменит и удалит её. Последняя строка вывода —
`notes-crud: create → read → update → read → delete — OK`. Токены сохранятся в `examples/.torrow-session.json`, поэтому
следующим примерам код не понадобится. Этот файл даёт доступ к учётной записи: не публикуйте его.

## С чего начать

| Задача | Пример |
| --- | --- |
| Вход по коду и выход | [auth/functional/login.ts](examples/node/auth/functional/login.ts) |
| Заметка: создать, прочитать, изменить, удалить | [item-notes/notes-crud.ts](examples/node/item-notes/notes-crud.ts) |
| Контакт: то же | [item-contacts/contacts-crud.ts](examples/node/item-contacts/contacts-crud.ts) |
| Услуга: то же | [item-services/services-crud.ts](examples/node/item-services/services-crud.ts) |
| Мастер записи: услуга с мастерами, свободное время, заказ гостя без входа | [booking/via-wizard/start-with-presets.ts](examples/node/booking/via-wizard/start-with-presets.ts) |
| «Мои записи» гостя: статус, срок отмены, отмена | [booking/via-wizard/my-bookings.ts](examples/node/booking/via-wizard/my-bookings.ts) |
| Обработка ошибок: время уже занято | [errors/server-error-booking-conflict.ts](examples/node/errors/server-error-booking-conflict.ts) |
| Виджет записи для сайта | [browser/booking-widget](examples/browser/booking-widget/index.html) |
| Гостевой заказ и оплата на странице | [browser/guest-order](examples/browser/guest-order/index.html) |
| Вход пользователя на странице | [browser/spa-auth](examples/browser/spa-auth/index.html) |

Node-примеры запускаются одинаково: `npx tsx --env-file=.env <путь к файлу>`. Запускайте их по одному: у бесплатной
учётной записи ограничено число собственных элементов, и при ошибке `MAX_NUMBER_OF_PERSONAL_LINKS` удалите в приложении
оставшиеся от прерванных запусков. Примеры для браузера:

```bash
npm --prefix examples/browser install
npm --prefix examples/browser run dev
```

Затем откройте `http://localhost:5173/`. Все примеры с описаниями — в [examples/README.md](examples/README.md).

## Ключ разработчика

Вход и обновление токенов сервер принимает только с ключом приложения — парой `clientId` и `clientSecret`. В
`@torrow/sdk-auth` встроен общий ключ: он для знакомства с SDK, запуска примеров, разработки и проверки. Число входов с
ним может быть ограничено.

**До передачи продукта пользователям получите собственный ключ.** Он бесплатный и нужен любому продукту на SDK, даже
если тот работает без входа пользователя.

1. Напишите в техническую поддержку Torrow: [Telegram](https://t.me/TorrowSupport) или support@torrow.net.
2. Укажите в обращении:
   - организацию, а если вы физическое лицо — фамилию, имя и отчество;
   - ссылку на сайт;
   - контактное лицо: фамилию, имя, отчество и должность;
   - телефон и электронную почту для связи;
   - название и назначение продукта.
3. Не позднее одной недели придёт ключ или отказ.
4. Передайте ключ в `appCredentials` везде, где SDK его принимает. В Node-примерах — это `TORROW_CLIENT_ID` и
   `TORROW_CLIENT_SECRET` в `.env`, в `spa-auth` — константа `appCredentials`.

Ключ можно включать в страницы, виджеты и мобильные приложения. Секрет из такого продукта увидит любой, поэтому ключ
обозначает продукт, а не защищает его и данные пользователей. Как скрыть секрет — в
[руководстве по авторизации](docs/guides/auth.md#ключ-разработчика).

## Перед выпуском продукта

- Замените встроенный ключ собственным.
- Сообщите пользователю, что продукт работает на сервисе Torrow, и дайте ссылку на
  [пользовательское соглашение](https://info.torrow.net/useragreement). Browser-примеры показывают такую ссылку.
- Для страницы на своём домене настройте прокси: сервер Torrow принимает запросы браузера только со страниц сайтов
  Torrow. Рецепт — [CORS и прокси](examples/browser/README.md#cors-и-прокси-на-своём-домене-b4). Серверным приложениям и
  мобильным с нативными HTTP-запросами он не нужен.

## Руководства

- [Понятия Torrow и SDK](docs/concepts.md) — с чего начать знакомство.
- [Вход и сессия](docs/guides/auth.md), [мастер записи](docs/guides/booking-wizard.md) — два главных руководства;
  остальные — в [docs/guides](docs/guides).
- [Обработка ошибок](docs/guides/errors.md).
- [Какой метод вызвать под задачу](docs/agents/capability-map.md) и [список методов](docs/agents/sdk-methods.md).
- [Изменения по версиям](CHANGELOG.md).

## Вопросы и ошибки

Сообщите об ошибке в [issues](https://github.com/torrowtechnologies/torrow-sdk-examples/issues): версия SDK, что
запускали, что ожидали и что получили. **Не прикладывайте токены, ключи, коды из писем, файлы `.env` и
`.torrow-session.json`, а также персональные данные** — issues видны всем. Код SDK закрыт; как предложить правку
примеров — в [CONTRIBUTING.md](CONTRIBUTING.md).

## Лицензии

- Примеры и руководства в этом репозитории — [MIT](LICENSE).
- Пакеты `@torrow/sdk-*` — собственная лицензия: SDK бесплатный, с ним можно создавать и продавать продукты, которые
  работают с Torrow. Полные условия — файл `LICENSE` внутри каждого пакета.
