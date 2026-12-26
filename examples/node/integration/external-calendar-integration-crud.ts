/**
 * Календарная интеграция: своя услуга → ExternalAuth → конфигурация → CAS → очистка.
 * @exampleMutates true
 */
import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  DeleteState,
  ExternalServiceType,
  AuthorizationType,
  AuthorizationPurposeType,
  isExternalCalendarIntegration,
  CaseEventType,
  TorrowSdkError,
} from "@torrow/sdk-client";
import type {
  AddExternalAuthReq,
  Integration,
  ExternalCalendarIntegration,
  ExternalCalendarIntegrationForCreateOrUpdate,
  ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

/** Тело временной услуги; имя задаётся в main уникальным для ручного поиска. */
const SERVICE_DRAFT: ServiceItemForCreateOrUpdate = {
  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

// Только регистрация pending OAuth: redirect не открываем, внешние действия не выполняем.
const AUTH_REQUEST: Omit<AddExternalAuthReq, "name"> = {
  authorizationType: AuthorizationType.Oauth,
  externalServiceType: ExternalServiceType.Google,
  solutionData: { purposes: [AuthorizationPurposeType.Calendar] },
  successRedirectUri: "https://example.invalid/sdk-oauth-success",
  errorRedirectUri: "https://example.invalid/sdk-oauth-error",
};

/** Для CAS нужна подтверждённая положительная версия именно изменяемого объекта. */
function versionOf(item: Pick<Integration, "meta">): number {
  const version = item.meta?.version;
  if (!Number.isInteger(version) || !version || version <= 0 || version > 2147483647) {
    throw new Error("Нет положительной версии объекта");
  }

  return version;
}

/** Отметка логического удаления — доказательство очистки, в отличие от одного ответа DELETE. */
function deleted(item: Pick<Integration, "meta">): boolean {
  return item.meta?.deleteState === DeleteState.Marked || item.meta?.deleteState === DeleteState.Deleted;
}

async function main(): Promise<void> {
  // Шаг 1. Сессию и профиль получаем через SDK, без внешних предметных ID.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/external-calendar-integration-crud",
  });
  const profileId = (await client.user.profiles.getDefault())?.id;
  if (!profileId) {
    throw new Error("Не найден профиль");
  }
  const name = `SDK Google integration ${randomBytes(8).toString("hex")}`;
  let serviceId: string | undefined;
  let externalAuthId: string | undefined;
  let integrationId: string | undefined;
  let failure: unknown;

  /** Читаем ровно свою полную конфигурацию независимо от ответа записи. */
  async function readIntegration(): Promise<ExternalCalendarIntegration> {
    const list = await client.integrations.list({ integrationIds: [integrationId!] });
    const item = list[0];
    if (list.length !== 1 || !isExternalCalendarIntegration(item) || item.id !== integrationId) {
      throw new Error("Не найден полный снимок интеграции");
    }

    return item;
  }

  try {
    // Шаг 2. Создаём собственную услугу, пока без интеграций. Имя нужно для ручного
    // поиска при неизвестном результате POST; повторять создание автоматически нельзя.
    console.log("temporaryName:", name);
    serviceId = (await client.services.create({ ...SERVICE_DRAFT, name }, { profileId })).id ?? undefined;
    if (!serviceId) {
      throw new Error("Нет ID созданной услуги; проверьте temporaryName");
    }
    console.log("serviceCreated:", serviceId);

    // Шаг 3. Регистрируем отдельную авторизацию Google, не завершая OAuth.
    // ID сохраняем даже при failed: частично созданный объект тоже требует очистки.
    // OAuth URL, provider message и исходный ответ никогда не печатаем.
    const authResponse = await client.externalConnections.create({ ...AUTH_REQUEST, name });
    externalAuthId = authResponse.externalAuth?.id ?? undefined;
    if (externalAuthId) {
      console.log("externalAuthCreated:", externalAuthId);
    }
    if (authResponse.failed || !externalAuthId) {
      throw new Error("Создание ExternalAuth недоступно; live-приёмка заблокирована");
    }
    const auth = await client.externalConnections.get(externalAuthId);
    if (
      auth.id !== externalAuthId ||
      auth.name !== name ||
      auth.externalServiceType !== AUTH_REQUEST.externalServiceType ||
      auth.authorizationType !== AUTH_REQUEST.authorizationType ||
      !isDeepStrictEqual(auth.solutionData, AUTH_REQUEST.solutionData)
    ) {
      throw new Error("Readback ExternalAuth не совпал с запросом");
    }
    console.log("externalAuthReadback: OK");

    // Шаг 4. Параметры определяют ветвь SDK: integrationType и discriminator не нужны.
    // RID идентифицирует подписку. GetTimetable подписываем, но не запускаем.
    const draft: ExternalCalendarIntegrationForCreateOrUpdate = {
      name,
      integrationParameters: { externalCalendars: [{ externalAuthId }] },
      integrationEvents: [{ rid: randomBytes(12).toString("hex"), eventType: CaseEventType.GetTimetable }],
    };
    integrationId = (await client.integrations.create(draft)).id ?? undefined;
    if (!integrationId) {
      throw new Error("Нет ID конфигурации; проверьте temporaryName");
    }
    console.log("integrationCreated:", integrationId);

    // Шаг 5. Независимый GET подтверждает сохранность параметров и подписки/RID.
    const before = await readIntegration();
    if (
      before.name !== name ||
      !isDeepStrictEqual(before.integrationParameters, draft.integrationParameters) ||
      !isDeepStrictEqual(before.integrationEvents, draft.integrationEvents)
    ) {
      throw new Error("Созданная конфигурация не совпала с draft");
    }

    // Шаг 6. Полностью заменяем связи только своей услуги со свежей версией CAS.
    const service = await client.services.get(serviceId);
    await client.services.updateIntegrations(serviceId, [integrationId], {
      versionToCheck: versionOf(service),
      isNeedAnnouncement: false,
    });
    if (!isDeepStrictEqual((await client.services.get(serviceId)).integrationIds, [integrationId])) {
      throw new Error("Привязка не подтверждена");
    }
    console.log("linkedReadback: OK");

    // Шаг 7. Обновляем только имя полной read-модели; параметры, события и технические
    // поля сохраняются. SDK нормализует метки и отправляет исходную meta.version для CAS.
    const current = await readIntegration();
    versionOf(current);
    const updatedName = `${name} updated`;
    try {
      await client.integrations.update({ ...current, name: updatedName }, { checkVersion: true });
    } catch (error) {
      // Ошибка ответа не доказывает отказ записи: читаем состояние, но не повторяем PUT.
      console.log("writeReconciled:", JSON.stringify({ updated: (await readIntegration()).name === updatedName }));
      throw error;
    }
    const after = await readIntegration();
    const { meta: _beforeMeta, ...beforeFields } = current;
    const { meta: _afterMeta, ...afterFields } = after;
    if (
      !isDeepStrictEqual(afterFields, { ...beforeFields, name: updatedName }) ||
      versionOf(after) <= versionOf(current)
    ) {
      throw new Error("CAS/readback не подтвердил сохранность соседних данных");
    }
    console.log(
      "updatedReadback:",
      JSON.stringify({ version: versionOf(after), parametersRetained: true, eventsRetained: true }),
    );
  } catch (error) {
    // Шаг 8. Сохраняем первичный отказ, не выдавая частичный сценарий за live-успех.
    failure = error;
    console.error("scenarioFailed: проверьте temporaryName и выданные ID; автоматического повтора нет");
  }

  try {
    // Шаг 9. Сначала отвязываем конфигурацию: удалять зависимые объекты раньше нельзя.
    if (serviceId) {
      const service = await client.services.get(serviceId);
      await client.services.updateIntegrations(serviceId, [], {
        versionToCheck: versionOf(service),
        isNeedAnnouncement: false,
      });
      if ((await client.services.get(serviceId)).integrationIds?.length) {
        throw new Error("Отвязка не подтверждена");
      }
      console.log("detachedReadback: OK");
    }

    // Шаг 10. Удаляем конфигурацию со свежей версией, проверяем свой tombstone.
    // Неизвестный исход DELETE разрешаем чтением; автоматического повтора записи нет.
    if (integrationId) {
      const item = await readIntegration();
      try {
        await client.integrations.delete(integrationId, { versionToCheck: versionOf(item), isNeedAnnouncement: false });
      } catch {
        /* Только последующий readback определяет результат DELETE. */
      }
      const list = await client.integrations.list({ integrationIds: [integrationId], includeDeleted: true });
      if (list.length !== 1 || list[0]?.id !== integrationId || !deleted(list[0])) {
        throw new Error("Удаление конфигурации не подтверждено");
      }
      console.log("integrationDeletedReadback: OK");
    }

    // Шаг 11. После удаления ссылающейся конфигурации удаляем свою pending ExternalAuth.
    // 404 принимаем только как результат контрольного чтения, не любого сбоя запроса.
    if (externalAuthId) {
      const auth = await client.externalConnections.get(externalAuthId);
      try {
        await client.externalConnections.delete(externalAuthId, {
          versionToCheck: versionOf(auth),
          isNeedAnnouncement: false,
        });
      } catch {
        /* Подтверждаем очистку отдельным чтением ниже. */
      }
      let confirmed = false;
      try {
        confirmed = deleted(await client.externalConnections.get(externalAuthId, { includeDeleted: true }));
      } catch (error) {
        confirmed = error instanceof TorrowSdkError && error.http?.status === 404;
      }
      if (!confirmed) {
        throw new Error("Удаление ExternalAuth не подтверждено");
      }
      console.log("externalAuthDeletedReadback: OK");
    }

    // Шаг 12. Удаляем только свою услугу без каскада/прикреплённых элементов.
    if (serviceId) {
      const service = await client.services.get(serviceId);
      try {
        await client.services.delete(serviceId, {
          versionToCheck: versionOf(service),
          isNeedAnnouncement: false,
        });
      } catch {
        /* Не угадываем результат по ответу DELETE. */
      }
      let confirmed = false;
      try {
        confirmed = deleted(await client.services.get(serviceId, { includeDeleted: true }));
      } catch (error) {
        confirmed = error instanceof TorrowSdkError && error.http?.status === 404;
      }
      if (!confirmed) {
        throw new Error("Удаление услуги не подтверждено");
      }
      console.log("serviceDeletedReadback: OK");
    }
  } catch (error) {
    // Не продолжаем удаление зависимостей при неизвестном состоянии. ID остаются в выводе.
    console.error("cleanupFailed: требуется ручная проверка выданных ID");
    failure ??= error;
  }

  // Шаг 13. Успех — только после всех предметных проверок и подтверждённой очистки.
  if (failure) {
    throw failure;
  }
  console.log("external-calendar-integration-crud — OK");
}

main().catch((error: unknown) => {
  // Безопасный итог не содержит OAuth URL, исходных тел или токенов.
  console.error(
    "external-calendar-integration-crud — FAILED",
    error instanceof TorrowSdkError ? error.category : "ScenarioFailure",
  );
  process.exitCode = 1;
});
