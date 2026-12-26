/**
 * Настройки услуги: create → чтение версии → patchBehaviorSettings → очистка полной заменой updateBehaviorSettings → delete.
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";
import { type ServiceItemForCreateOrUpdate, TorrowSdkError, type ServiceBehaviorSettings } from "@torrow/sdk-client";

// Меняем только перечисленные настройки; остальные поля patch сохраняет.
// Сроки указаны в единицах из имени поля: минуты либо секунды.
const settingsPatch: Partial<ServiceBehaviorSettings> = {
  // Название для отображения в приложении; серверное имя создаваемого заказа не меняется.
  orderName: "Запись",
  timeZone: "Asia/Almaty",
  marginTimeSec: 3600,
  disableUpdateOrderTimeBeforeMinutes: 300,
  disableCancelMyParticipationBeforeMinutes: 300,
  unavailableBookingMessage: "Запись откроется позже",
  discountPercentageFieldName: "Скидка",
};

const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK BehaviorSettings (temp)",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

async function main(): Promise<void> {
  // Общий helper открывает сессию; токены не нужны в данных услуги и не выводятся в лог.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/services-behavior-settings" });

  // Создаём отдельную временную услугу в доступном профиле, чтобы не менять рабочие данные.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Для создания временной услуги нужен профиль.");
  }
  const created = await client.services.create(serviceDraft, { profileId });
  const serviceId = created.id;
  if (!serviceId) {
    throw new Error("create: отсутствует ID услуги");
  }

  // Версия относится ко всей услуге. versionToCheck необязательна (без неё PUT проверяет версию своего GET):
  // с ней SDK отклонит patch, если услуга изменилась после этого чтения.
  const before = await client.services.getBehaviorSettings(serviceId);
  const updated = await client.services.patchBehaviorSettings(serviceId, settingsPatch, {
    versionToCheck: before.version,
  });

  // patch возвращает записанный итог и не делает readback.
  // Отдельно читаем состояние сервера и проверяем версию, полноту и значения изменённых полей.
  const observed = await client.services.getBehaviorSettings(serviceId);
  if (observed.version !== updated.version || observed.problems.length) {
    throw new Error("Результат изменился либо прочитан неполностью.");
  }
  for (const [field, expected] of Object.entries(settingsPatch)) {
    if (observed.settings[field as keyof ServiceBehaviorSettings] !== expected) {
      throw new Error(`Не совпала настройка ${field}`);
    }
  }

  // Для сброса пользовательского названия в UI (orderName) берём проверенный полный снимок и исключаем это поле.
  // update очищает все пропущенные настройки, поэтому остальные поля нужно передать целиком.
  // Снимок с problems для такой замены непригоден; выше мы уже проверили их отсутствие.
  const { orderName: removed, ...settings } = observed.settings;
  void removed;
  const cleared = await client.services.updateBehaviorSettings(serviceId, settings, {
    versionToCheck: observed.version,
  });
  console.log({ serviceId, version: cleared.version, changed: cleared.changed, settings: cleared.settings });

  // После успешного сценария удаляем временную услугу по последней известной версии.
  // Если её успели изменить, проверка версии не даст удалить чужие изменения.
  await client.services.delete(serviceId, { versionToCheck: cleared.version });
}

// При ошибке не повторяем запись или удаление вслепую: сервер мог применить запрос
// до потери ответа. Сначала нужно прочитать состояние оставшейся временной услуги.
void main().catch((error: unknown) => {
  if (error instanceof TorrowSdkError) {
    console.error(error.toJSON());
  }
  console.error("Пример не завершён. Перед повтором прочитайте актуальное состояние временной услуги.");
  process.exitCode = 1;
});
