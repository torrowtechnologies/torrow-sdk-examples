/**
 * Создание события с участием создателя и его личным напоминанием — `client.cases.create(item, { checkIn })`.
 * С непустыми `checkIn.reminders` фасад сам выбирает `PUT /api/v1/cases` (оболочка `CreateCaseReq`).
 *
 * Напоминание за 15 минут до `beginDate` собирает `PersonalReminders.create` (rid и канал Push по умолчанию).
 * Сессия: **`openExampleAuthSession`** (`TorrowAuth.connect` / OTP) (см. **`examples/node/_shared/README.md`**).
 * Без участия создателя — `cases-create-item.ts`.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { DeliveryChannel, PersonalReminders } from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

async function main(): Promise<void> {
  // Сессия + создание события с опциями create
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP на шлюзе; опциональны, если в файле уже есть access
  // - FileTokenStorage: путь к JSON-файлу токенов сессии (TORROW_TOKEN_FILE)
  // - deviceId из файла/env + deviceType из env
  // - TorrowAuth.connect → refresh при необходимости; если токенов нет — OTP (IMAP/stdin)
  // - если access не появился — выход с понятным сообщением
  // Готовый API-клиент: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/cases-create-with-options",
  });

  // Получение профиля пользователя
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  // Событие + напоминание за 15 мин до beginDate
  const beginDate = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const endDate = new Date(beginDate.getTime() + 60 * 60 * 1000);
  const caseItem = {
    name: "SDK cases-create-with-options",
    description: "Case with the creator's PersonalReminder via cases.create checkIn.",
    beginDate,
    endDate,
  };

  // Момент считается от beginDate того же тела: так напоминание согласовано с началом события. Как в приложении,
  // уже прошедший момент заменяется самим началом. Литерал без notificationWay сервер сохранил бы, но не отправил бы.
  const remindAt = beginDate.getTime() - 15 * 60 * 1000;
  const reminder = PersonalReminders.create({
    date: new Date(remindAt < Date.now() ? beginDate.getTime() : remindAt),
    name: "SDK reminder 15 min before",
  });

  // Сервер сохраняет напоминания при создании события только вместе с участием создателя: они задаются в checkIn.
  const created = await client.cases.create(caseItem, { profileId, checkIn: { reminders: [reminder] } });
  console.log("create:", JSON.stringify(summarizeExampleResult(created)));

  const caseId = created.id;
  if (!caseId) {
    throw new Error("create: в ответе нет id");
  }

  // Отдельное чтение подтверждает, что напоминание сохранено с rid и каналом фабрики
  const saved = (await client.cases.get(caseId)).personalInfo?.personalReminders ?? [];
  if (saved.length !== 1 || saved[0]?.rid !== reminder.rid) {
    throw new Error(`create: ожидалось одно сохранённое напоминание, получено ${saved.length}`);
  }
  if (saved[0]?.notificationWay?.deliveryWayList?.[0]?.deliveryChannel !== DeliveryChannel.Push) {
    throw new Error("create: у напоминания нет канала Push");
  }
  if (saved[0]?.date?.getTime() !== beginDate.getTime() - 15 * 60 * 1000) {
    throw new Error("create: напоминание не за 15 минут до начала");
  }
  console.log("reminders: одно напоминание сохранено");

  // Удаление созданного события
  const deletedCount = await client.cases.delete(caseId);
  console.log(`delete: removed ${deletedCount} item(s)`);
  console.log("cases-create-with-options: create (checkIn.reminders) → delete — OK");
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
