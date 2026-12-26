/** WebHook-интеграция: услуга → конфигурация → привязка → CAS → readback → очистка. */
import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { DeleteState, isWebHookIntegration, CaseEventType, TorrowSdkError } from "@torrow/sdk-client";
import type {
  Integration,
  ServiceItemForCreateOrUpdate,
  WebHookIntegration,
  WebHookIntegrationForCreateOrUpdate,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

/** Тело временной услуги; имя задаётся в main уникальным для ручного поиска. */
const SERVICE_DRAFT: ServiceItemForCreateOrUpdate = {
  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

// Адрес и ключи вымышленные: пример проверяет хранение конфигурации, а не доставку WebHook.
const INITIAL_URL = "https://example.invalid/sdk-webhook?apiToken=synthetic-old&message=keep%20encoding";
const UPDATED_URL = "https://example.invalid/sdk-webhook?apiToken=synthetic-new&message=keep%20encoding";

/** Положительная версия нужна для CAS; отсутствие версии не означает разрешение безусловной записи. */
function versionOf(item: Integration): number {
  const version = item.meta?.version;
  if (!Number.isInteger(version) || !version || version <= 0 || version > 2147483647) {
    throw new Error("Нет положительной версии интеграции");
  }

  return version;
}

async function main(): Promise<void> {
  // Шаг 1. Восстанавливаем сессию общим helper; при необходимости он выполняет вход.
  // Сам пример не хранит и не выводит токены авторизации.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/webhook-integration-crud" });

  // Шаг 2. Получаем профиль через SDK: его ID нужен для создания своей временной услуги.
  // Без доступного профиля останавливаемся до предметных записей.
  const profileId = (await client.user.profiles.getDefault())?.id;
  if (!profileId) {
    throw new Error("Не найден профиль пользователя");
  }

  // Шаг 3. Уникальное имя помогает найти данные при неизвестном результате POST.
  // ID запоминаем только из ответов создания; исходную ошибку сохраняем до завершения очистки.
  const name = `SDK webhook CRUD ${randomBytes(8).toString("hex")}`;
  let serviceId: string | undefined;
  let integrationId: string | undefined;
  let failure: unknown;

  /** Всегда читаем серверный снимок по известному ID, не используя ответ PUT как доказательство. */
  async function readHook(): Promise<WebHookIntegration> {
    // У integrations нет отдельного get: запрашиваем list с одним ID и требуем
    // ровно одну WebHook-конфигурацию, чтобы не записать неполный или чужой снимок.
    const hooks = await client.integrations.list({ integrationIds: [integrationId!] });
    const hook = hooks[0];
    if (hooks.length !== 1 || !hook || !isWebHookIntegration(hook) || hook.id !== integrationId) {
      throw new Error("Не найден полный снимок WebHook-интеграции");
    }

    return hook;
  }

  try {
    // Шаг 4. Создаём свою услугу без интеграций и сохраняем подтверждённый сервером ID.
    // Услуга создаётся первой. CreateOrder не вызывается этим сценарием:
    // заказы не создаются, URL example.invalid не является внешним рабочим webhook.
    console.log("temporaryName:", name);
    const service = await client.services.create({ ...SERVICE_DRAFT, name }, { profileId });
    serviceId = service.id ?? undefined;
    if (!serviceId) {
      throw new Error("Неизвестный результат создания услуги: требуется ручной поиск по temporaryName");
    }
    console.log("serviceCreated:", serviceId);

    // Шаг 5. Готовим отдельную WebHook-конфигурацию: URL — адрес получателя,
    // URL определяет вид интеграции, RID — идентичность подписки на событие;
    // integrationType и discriminator SDK сам добавит в DTO перед отправкой.
    // Интеграция пока не связана с услугой; событие CreateOrder мы не запускаем.
    const draft: WebHookIntegrationForCreateOrUpdate = {
      name,
      integrationParameters: { url: INITIAL_URL },
      integrationEvents: [
        {
          rid: randomBytes(12).toString("hex"),
          eventType: CaseEventType.CreateOrder,
        },
      ],
    };

    // Шаг 6. Сохраняем конфигурацию через SDK и берём её ID из ответа.
    // Без ID продолжить чтение, привязку и безопасное удаление конфигурации нельзя.
    const created = await client.integrations.create(draft);
    integrationId = created.id ?? undefined;
    if (!integrationId) {
      throw new Error("Неизвестный результат создания интеграции: требуется ручной поиск по temporaryName");
    }
    console.log("integrationCreated:", integrationId);

    // Шаг 7. Отдельно перечитываем созданный объект и сверяем имя, URL и события/RID.
    // Успешный POST сам по себе ещё не проверяет последующее чтение этих данных.
    const before = await readHook();
    if (
      before.name !== name ||
      before.integrationParameters.url !== INITIAL_URL ||
      JSON.stringify(before.integrationEvents) !== JSON.stringify(draft.integrationEvents)
    ) {
      throw new Error("Созданная конфигурация не совпала с данными сценария");
    }

    // Шаг 8. Привязываем конфигурацию к своей услуге. updateIntegrations заменяет весь
    // список связей; свежая версия услуги защищает эту замену от конкурентной записи.
    const serviceBeforeLink = await client.services.get(serviceId);
    await client.services.updateIntegrations(serviceId, [integrationId], {
      versionToCheck: serviceBeforeLink.meta?.version,
      isNeedAnnouncement: false,
    });

    // Шаг 9. Перечитываем услугу и проверяем именно её integrationIds:
    // создание конфигурации отдельно от услуги не означает автоматическую привязку.
    const linked = await client.services.get(serviceId);
    if (JSON.stringify(linked.integrationIds) !== JSON.stringify([integrationId])) {
      throw new Error("Readback не подтвердил привязку интеграции");
    }
    console.log("linkedReadback: OK");

    // Шаг 10. Читаем свежую конфигурацию, проверяем версию и меняем только URL в её копии.
    // checkVersion:true передаёт CAS по meta.version самой интеграции, а не услуги.
    // Полный снимок сохраняет соседние поля. При сбое PUT сначала перечитываем известный ID;
    // повторной записи нет, первичный сбой остаётся ошибкой даже при применённом изменении.
    const current = await readHook();
    versionOf(current);
    try {
      await client.integrations.update(
        {
          ...current,
          integrationParameters: { ...current.integrationParameters, url: UPDATED_URL },
        },
        { checkVersion: true },
      );
    } catch (error) {
      // Ошибка ответа не доказывает отказ записи: читаем фактический URL для диагностики,
      // но не повторяем PUT и не превращаем исходную ошибку в успешный результат примера.
      const reconciled = await readHook();
      console.log(
        "writeReconciled:",
        JSON.stringify({ updated: reconciled.integrationParameters.url === UPDATED_URL }),
      );
      throw error;
    }

    // Шаг 11. Независимым чтением подтверждаем новый URL, рост версии и сохранность
    // всех соседних данных. Исключаем только root meta, которые сервер штатно обновляет.
    const after = await readHook();
    const { meta: _beforeMeta, ...beforeFields } = current;
    const { meta: _afterMeta, ...afterFields } = after;
    if (
      !isDeepStrictEqual(afterFields, {
        ...beforeFields,
        integrationParameters: { ...current.integrationParameters, url: UPDATED_URL },
      }) ||
      versionOf(after) <= versionOf(current)
    ) {
      throw new Error("Независимое чтение не подтвердило CAS и сохранение соседних данных");
    }
    console.log("updatedReadback:", JSON.stringify({ version: versionOf(after), eventsRetained: true }));
  } catch (error) {
    // Шаг 12. Сохраняем первичную ошибку: следующая очистка не должна скрыть причину сбоя.
    failure = error;

    // POST без известного ID нельзя сверить через list: backend требует integrationIds.
    // temporaryName остаётся в выводе для ручной проверки, слепого POST retry нет.
    console.error("scenarioFailed: проверьте temporaryName и выданные ID; автоматического повтора нет");
  }
  {
    // Шаг 13. Очищаем только объекты с подтверждёнными ID, в обратном порядке зависимостей:
    // сначала отвязываем интеграцию от услуги, затем удаляем конфигурацию и саму услугу.
    // Ошибка cleanup сохраняется отдельно и не заменяет исходную ошибку сценария.
    try {
      if (serviceId) {
        // 13.1. Свежий GET даёт версию для очистки списка связей; [] означает полную отвязку.
        const service = await client.services.get(serviceId);
        await client.services.updateIntegrations(serviceId, [], {
          versionToCheck: service.meta?.version,
          isNeedAnnouncement: false,
        });

        // До удаления конфигурации убеждаемся чтением, что услуга на неё больше не ссылается.
        const detached = await client.services.get(serviceId);
        if (detached.integrationIds?.length) {
          throw new Error("Readback не подтвердил отвязку");
        }
      }
      if (integrationId) {
        // 13.2. Удаляем свою конфигурацию с её текущей версией; старую версию PUT не переиспользуем.
        const hook = await readHook();
        try {
          await client.integrations.delete(integrationId, {
            versionToCheck: versionOf(hook),
            isNeedAnnouncement: false,
          });
        } catch {
          // DELETE может примениться до транспортной ошибки; решение принимается только после list.
        }

        // Активный list для удалённого ID возвращает серверный HTTP 500, а не пустой массив.
        // Поэтому проверяем собственный tombstone через includeDeleted, не угадывая исход по ошибке.
        const remaining = await client.integrations.list({ integrationIds: [integrationId], includeDeleted: true });
        const deletedHook = remaining[0];
        if (
          remaining.length !== 1 ||
          deletedHook?.id !== integrationId ||
          (deletedHook.meta?.deleteState !== DeleteState.Marked &&
            deletedHook.meta?.deleteState !== DeleteState.Deleted)
        ) {
          throw new Error("Удаление интеграции не подтверждено");
        }
        console.log("integrationDeletedReadback: OK");
      }
      if (serviceId) {
        // 13.3. Удаляем только временную услугу: cascade/withPinnedItems по умолчанию выключены,
        // чтобы очистка не захватывала связанные элементы. Версия снова берётся свежим GET.
        const service = await client.services.get(serviceId);
        try {
          await client.services.delete(serviceId, {
            versionToCheck: service.meta?.version ?? undefined,
            isNeedAnnouncement: false,
          });
        } catch {
          // Readback ниже отличает применённый DELETE от неизвестного результата; retry отсутствует.
        }

        // Успех DELETE проверяем отдельно: принимаем серверную отметку удаления или HTTP 404.
        // Другую ошибку чтения нельзя считать доказательством удаления.
        let deleted = false;
        try {
          const read = await client.services.get(serviceId, { includeDeleted: true });
          deleted = read.meta?.deleteState === DeleteState.Deleted || read.meta?.deleteState === DeleteState.Marked;
        } catch (error) {
          deleted = error instanceof TorrowSdkError && error.http?.status === 404;
        }
        if (!deleted) {
          throw new Error("Удаление услуги не подтверждено");
        }
        console.log("serviceDeletedReadback: OK");
      }
    } catch (error) {
      // При неизвестном состоянии останавливаем очистку, оставляя выданные ID для проверки.
      // Первичная ошибка сценария имеет приоритет; ошибка очистки тоже делает итог неуспешным.
      console.error("cleanupFailed: требуется ручная проверка выданных ID");
      failure ??= error;
    }
  }

  // Шаг 14. OK выводится только после всех проверок и подтверждённой очистки.
  // Если сценарий или очистка завершились ошибкой, передаём её в безопасный обработчик ниже.
  if (failure) {
    throw failure;
  }
  console.log("webhook-integration-crud — OK");
}

main().catch((error: unknown) => {
  // Финальная диагностика содержит только категорию; URL, токены, исходный body и stack не печатаем.
  console.error(
    "webhook-integration-crud — FAILED",
    error instanceof TorrowSdkError ? error.category : "ScenarioFailure",
  );
  process.exitCode = 1;
});
