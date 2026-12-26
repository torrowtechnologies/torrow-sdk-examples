/**
 * Изменение hideMessengerConnectUi и восстановление полного предметного снимка с CAS на временной услуге:
 * create → getBehaviorSettings → patchBehaviorSettings → проверка → updateBehaviorSettings (восстановление) →
 * проверка → delete.
 * @exampleMutates true
 */
import { TorrowSdkError, TorrowSdkErrorCategory, type ServiceItemForCreateOrUpdate } from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK messenger connect UI (temp)",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

/** Стадии явных вызовов примера; GET/PUT внутри обновления выполняет SDK. */
enum ExampleStage {
  Auth = "Авторизация",
  Create = "Создание временной услуги",
  Read = "Чтение",
  Update = "Обновление",
  Verify = "Проверка обновления",
  Restore = "Восстановление",
  VerifyRestore = "Проверка восстановления",
  Delete = "Удаление временной услуги",
}
let stage = ExampleStage.Auth;
let serviceId: string | undefined;
let updateConfirmed = false;

async function main(): Promise<void> {
  // Открываем общую сессию примеров; секреты остаются внутри auth-helper.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/services-update-messenger-connect-ui",
  });

  // Отдельная временная услуга в первом доступном профиле: рабочие данные не меняются.
  stage = ExampleStage.Create;
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Для создания временной услуги нужен профиль.");
  }
  const created = await client.services.create(serviceDraft, { profileId });
  serviceId = created.id ?? undefined;
  if (!serviceId) {
    throw new Error("create: отсутствует ID услуги");
  }
  console.log({ created: serviceId });

  // Сохраняем все предметные настройки для последующего восстановления.
  // problems означает, что часть значений не удалось прочитать однозначно: такой снимок
  // нельзя восстанавливать полной заменой, поэтому останавливаемся до записи.
  stage = ExampleStage.Read;
  const before = await client.services.getBehaviorSettings(serviceId);
  if (before.problems.length) {
    throw new Error("Исходный предметный снимок неполон; восстановление небезопасно.");
  }

  // Переключаем только UI-флаг; patch сохраняет остальные настройки.
  // Явная versionToCheck защищает прочитанный снимок от конкурентного изменения.
  stage = ExampleStage.Update;
  const updated = await client.services.patchBehaviorSettings(
    serviceId,
    { hideMessengerConnectUi: !before.settings.hideMessengerConnectUi },
    { versionToCheck: before.version },
  );

  // SDK подтвердил ответ PUT; это ещё не подтверждение состояния отдельным чтением.
  updateConfirmed = true;

  // SDK не читает после записи автоматически. Проверяем результат отдельным GET:
  // новая версия должна совпадать, снимок быть полным, а флаг — иметь ожидаемое значение.
  stage = ExampleStage.Verify;
  const observed = await client.services.getBehaviorSettings(serviceId);
  if (
    observed.version !== updated.version ||
    observed.problems.length ||
    observed.settings.hideMessengerConnectUi !== updated.settings.hideMessengerConnectUi
  ) {
    throw new Error("Наблюдаемое состояние не подтверждает ожидаемый результат.");
  }

  // Восстанавливаем весь исходный снимок полной заменой (update), а не только значение UI-флага.
  // Версия подтверждённого PUT не позволит затереть изменения, внесённые кем-то после него.
  stage = ExampleStage.Restore;
  const restored = await client.services.updateBehaviorSettings(serviceId, before.settings, {
    versionToCheck: updated.version,
  });

  // Вторым самостоятельным GET проверяем версию результата восстановления и все настройки.
  stage = ExampleStage.VerifyRestore;
  const final = await client.services.getBehaviorSettings(serviceId);
  if (
    final.version !== restored.version ||
    final.problems.length ||
    JSON.stringify(final.settings) !== JSON.stringify(before.settings)
  ) {
    throw new Error("Восстановление предметных настроек не подтверждено.");
  }

  // Удаляем временную услугу по последней известной версии: чужие изменения проверка версии не затрёт.
  stage = ExampleStage.Delete;
  await client.services.delete(serviceId, { versionToCheck: final.version });
  console.log({ serviceId, version: final.version, restored: true, deleted: true });
}

// Стадия помогает понять, какая операция не завершилась. После отправки PUT ошибка
// не доказывает отсутствие записи; перед повтором или удалением нужно прочитать состояние.
// Временная услуга после ошибки не удаляется автоматически — её ID выведен выше.
void main().catch((error: unknown) => {
  console.error({ stage, serviceId, updateConfirmed });

  // toJSON содержит только безопасные категории, стадию, HTTP-метаданные и целевой effect.
  if (error instanceof TorrowSdkError) {
    if (error.category === TorrowSdkErrorCategory.VersionConflict) {
      console.error("Версия изменилась; перед новым изменением перечитайте настройки.");
    }
    console.error(error.toJSON());
  } else {
    console.error({ message: "Пример остановлен; исходную ошибку исследуйте отдельно без публикации секретов." });
  }
  process.exitCode = 1;
});
