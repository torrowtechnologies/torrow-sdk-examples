/**
 * Общая Wappi-интеграция двух услуг: preview → OLD-фильтр → CAS → no-op → очистка.
 * @exampleMutates true
 */
import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  DeleteState,
  CaseEventType,
  isWebHookIntegration,
  TorrowSdkError,
  type Integration,
  type ServiceItemForCreateOrUpdate,
  type WebHookIntegrationForCreateOrUpdate,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

// Все ключи и предметные данные принадлежат этому примеру. Пробел и '+' в токенах,
// соседние параметры и fragment позволяют проверить, что изменяется только значение apiToken.
const OLD_TOKEN = "synthetic old+token";
const NEW_TOKEN = "synthetic new+token";
const INITIAL_URL =
  "https://hooks.torrow.net/webhook/wappi?message=Текст%20+%2B&apiToken=synthetic%20old%2Btoken&other=%2f#keep";
const EXPECTED_URL =
  "https://hooks.torrow.net/webhook/wappi?message=Текст%20+%2B&apiToken=synthetic%20new%2Btoken&other=%2f#keep";
const SERVICE_DRAFT: ServiceItemForCreateOrUpdate = {
  description: "Временная услуга SDK: синтетическая ротация Wappi без создания заказов",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

/**
 * undefined означает пропуск, исходная строка — no-op; новая строка меняет только значение apiToken.
 * OLD undefined снимает ограничение. Декодирование query нужно для сравнения, но не для пересборки URL.
 */
function replacementUrl(source: string, newToken: string, oldToken?: string): string | undefined {
  // Проверяем настройку до разбора ссылки: пустой OLD — ошибка ввода, а не отключённый фильтр.
  if (!newToken || oldToken === "") {
    throw new Error("Токен замены и заданный старый токен должны быть непустыми");
  }

  try {
    // Сначала определяем адрес Wappi. URL используем для проверки, но не сериализуем обратно:
    // пересборка могла бы изменить исходное кодирование остальных query-параметров.
    const parsed = new URL(source);
    if (parsed.protocol !== "https:" || parsed.host !== "hooks.torrow.net" || parsed.pathname !== "/webhook/wappi") {
      return undefined;
    }

    // Fragment после '#' не относится к query: ищем параметр только между '?' и '#'/концом строки.
    const fragmentStart = source.indexOf("#");
    const queryEnd = fragmentStart < 0 ? source.length : fragmentStart;
    const queryStart = source.indexOf("?");
    if (queryStart < 0 || queryStart >= queryEnd) {
      return undefined;
    }

    // Запоминаем границы значения в исходной строке и его декодированное представление отдельно.
    // Encoded-имена тоже декодируем, чтобы apiToken и api%54oken считались дубликатами.
    const matches: {
      /** Начало значения в исходной URL-строке, после знака '='. */
      start: number;
      /** Исключающая правая граница исходного значения, перед '&' или fragment. */
      end: number;
      /** Декодированное значение query-параметра для сравнения токенов. */
      value: string;
    }[] = [];
    let offset = queryStart + 1;
    for (const part of source.slice(offset, queryEnd).split("&")) {
      const equals = part.indexOf("=");
      const name = equals < 0 ? part : part.slice(0, equals);
      if (decodeURIComponent(name.replaceAll("+", " ")) === "apiToken") {
        const valueStart = equals < 0 ? part.length : equals + 1;
        matches.push({
          start: offset + valueStart,
          end: offset + part.length,
          value: decodeURIComponent(part.slice(valueStart).replaceAll("+", " ")),
        });
      }
      offset += part.length + 1;
    }

    // Однозначная замена возможна только при одном параметре: отсутствие или дубликаты пропускаем.
    const match = matches[0];
    if (matches.length !== 1 || !match) {
      return undefined;
    }

    // Проверяем no-op раньше OLD: повторная встреча уже обновлённой интеграции не требует записи.
    if (match.value === newToken) {
      return source;
    }

    // Необязательный OLD ограничивает замену точным совпадением декодированного значения.
    if (oldToken !== undefined && match.value !== oldToken) {
      return undefined;
    }

    // Параметр без '=' также имеет пустое значение; добавляем разделитель только в этом случае.
    const separator = source[match.start - 1] === "=" ? "" : "=";

    // Новое значение кодируем один раз и вставляем между прежними границами;
    // префикс, остальные параметры и fragment остаются в исходном виде.
    return source.slice(0, match.start) + separator + encodeURIComponent(newToken) + source.slice(match.end);
  } catch {
    // Повреждённый URL или percent-encoding не даёт разрешения на запись.
    return undefined;
  }
}

/** CAS использует meta.version прочитанного снимка Integration или услуги; допустима положительная int32. */
function versionOf(item: Pick<Integration, "meta">): number {
  const version = item.meta?.version;
  if (!Number.isInteger(version) || !version || version <= 0 || version > 2147483647) {
    throw new Error("Нет пригодной версии для CAS");
  }

  return version;
}

async function main(): Promise<void> {
  // Шаг 1. До HTTP проверяем совпадение OLD, отключённый OLD, несовпадение и повторный no-op.
  // Ожидаемый URL задан явно: эта проверка обнаружит изменение соседних байтов ссылки.
  if (
    replacementUrl(INITIAL_URL, NEW_TOKEN, OLD_TOKEN) !== EXPECTED_URL ||
    replacementUrl(INITIAL_URL, NEW_TOKEN) !== EXPECTED_URL ||
    replacementUrl(INITIAL_URL, NEW_TOKEN, "different") !== undefined ||
    replacementUrl(EXPECTED_URL, NEW_TOKEN, OLD_TOKEN) !== EXPECTED_URL
  ) {
    throw new Error("Не выполнен контракт точечной замены токена");
  }

  // Шаг 2. Проверяем безопасный пропуск другого адреса, отсутствующего/дублирующегося
  // apiToken и повреждённого кодирования. Это локальные данные, запросов по этим URL нет.
  const skippedUrls = [
    "http://hooks.torrow.net/webhook/wappi?apiToken=old",
    "https://example.invalid/webhook/wappi?apiToken=old",
    "https://hooks.torrow.net/other?apiToken=old",
    "https://hooks.torrow.net/webhook/wappi?message=keep",
    "https://hooks.torrow.net/webhook/wappi?apiToken=old&api%54oken=old",
    "https://hooks.torrow.net/webhook/wappi?apiToken=%ZZ",
  ];
  if (skippedUrls.some((url) => replacementUrl(url, NEW_TOKEN) !== undefined)) {
    throw new Error("Неоднозначная или неподходящая ссылка не пропущена");
  }

  // Шаг 3. Пустая строка OLD должна отклоняться; только undefined отключает фильтр старого ключа.
  let emptyRejected = false;
  try {
    replacementUrl(INITIAL_URL, NEW_TOKEN, "");
  } catch {
    emptyRejected = true;
  }
  if (!emptyRejected) {
    throw new Error("Пустой OLD должен отклоняться");
  }
  console.log("URL selection/OLD/undefined/exact bytes: OK");

  // Шаг 4. Восстанавливаем общую сессию и получаем профиль через SDK.
  // Если профиля нет, временные услуги ещё не создавались и предметных изменений не было.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/wappi-api-token-update" });
  const profileId = (await client.user.profiles.getDefault())?.id;
  if (!profileId) {
    throw new Error("Не найден профиль пользователя");
  }

  // Шаг 5. Уникальное имя помогает ручной сверке при неизвестном POST.
  // Храним подтверждённые ID для очистки и считаем только PUT ротации, исключая привязки/удаления.
  const name = `SDK Wappi ${randomBytes(8).toString("hex")}`;
  const serviceIds: string[] = [];
  let integrationId: string | undefined;
  let failure: unknown;
  let rotationPuts = 0;

  try {
    // Шаг 6. Создаём две собственные услуги A/B до интеграции и сохраняем их серверные ID.
    // CreateOrder не вызывается: в сценарии нет заказов/событий webhook.
    console.log("temporaryName:", name);
    for (const suffix of ["A", "B"]) {
      const created = await client.services.create(
        {
          ...SERVICE_DRAFT,
          name: `${name} ${suffix}`,
        },
        { profileId },
      );
      if (!created.id) {
        throw new Error("Неизвестный POST услуги: ручная сверка temporaryName");
      }
      serviceIds.push(created.id);
      console.log("serviceCreated:", created.id);
    }

    // Шаг 7. Готовим одну общую конфигурацию с исходным синтетическим ключом.
    // RID идентифицирует подписку на CreateOrder; после смены URL он должен сохраниться.
    // SDK определяет WebHook по URL и сам добавляет integrationType и discriminator в DTO.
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

    // Сохраняем конфигурацию отдельно от услуг: сам POST не создаёт привязки.
    // ID ответа нужен для чтения и безопасной очистки; при его отсутствии останавливаем сценарий.
    const created = await client.integrations.create(draft);
    integrationId = created.id ?? undefined;
    if (!integrationId) {
      throw new Error("Неизвестный POST интеграции: ручная сверка temporaryName");
    }
    console.log("integrationCreated:", integrationId);

    // Шаг 8. В каждой услуге заменяем список integrationIds на один общий ID.
    // Для каждой записи читаем свою версию услуги и отдельно подтверждаем привязку GET-запросом.
    for (const serviceId of serviceIds) {
      const before = await client.services.get(serviceId);
      await client.services.updateIntegrations(serviceId, [integrationId], {
        versionToCheck: versionOf(before),
        isNeedAnnouncement: false,
      });
      const linked = await client.services.get(serviceId);
      if (!isDeepStrictEqual(linked.integrationIds, [integrationId])) {
        throw new Error("Привязка общей интеграции не подтверждена");
      }
    }
    console.log("twoServiceLinksReadback: OK");

    // Шаг 9. Начинаем с первой услуги: получаем её integrationIds и читаем конфигурацию
    // через filtered list. Проверяем, что пришёл именно один ожидаемый WebHook.
    const firstService = await client.services.get(serviceIds[0]!);
    const initialList = await client.integrations.list({ integrationIds: firstService.integrationIds });
    const initial = initialList[0];
    if (initialList.length !== 1 || !isWebHookIntegration(initial) || initial.id !== integrationId) {
      throw new Error("Нет полного снимка общей интеграции");
    }

    // Preview вычисляет будущий URL, а несовпадающий OLD запрещает замену.
    // В обоих случаях update не вызывается, поэтому конфигурация должна остаться прежней.
    if (
      initial.integrationParameters.url !== INITIAL_URL ||
      replacementUrl(initial.integrationParameters.url, NEW_TOKEN, OLD_TOKEN) !== EXPECTED_URL ||
      replacementUrl(initial.integrationParameters.url, NEW_TOKEN, "different") !== undefined
    ) {
      throw new Error("Preview или OLD mismatch не подтверждены");
    }

    // Повторное чтение и счётчик PUT подтверждают отсутствие записи, включая изменение версии.
    const unchanged = (await client.integrations.list({ integrationIds: [integrationId] }))[0];
    if (!isWebHookIntegration(unchanged) || !isDeepStrictEqual(unchanged, initial) || rotationPuts !== 0) {
      throw new Error("Preview/mismatch изменил интеграцию");
    }
    console.log("preview/OLD mismatch: zero PUT, readback OK");

    // Шаг 10. Перед применением читаем свежую конфигурацию и повторно проверяем OLD.
    // Между preview и записью данные могли измениться; старый снимок для PUT не используем.
    const current = (await client.integrations.list({ integrationIds: [integrationId] }))[0];
    if (!isWebHookIntegration(current)) {
      throw new Error("Нет свежей WebHook-конфигурации");
    }
    versionOf(current);
    const nextUrl = replacementUrl(current.integrationParameters.url, NEW_TOKEN, OLD_TOKEN);
    if (nextUrl !== EXPECTED_URL) {
      throw new Error("Текущий токен не соответствует ожидаемому старому");
    }

    // Шаг 11. Выполняем один полный PUT с checkVersion:true по meta.version интеграции.
    // Копируем весь снимок и вложенные параметры, меняя только URL и сохраняя события/RID.
    try {
      rotationPuts += 1;
      await client.integrations.update(
        {
          ...current,
          integrationParameters: {
            ...current.integrationParameters,
            url: nextUrl,
          },
        },
        { checkVersion: true },
      );
    } catch (error) {
      // Потерянный ответ может означать уже применённую запись: сначала перечитываем состояние.
      // Повторного PUT нет, а исходная ошибка остаётся причиной неуспешного завершения примера.
      const reconciled = (await client.integrations.list({ integrationIds: [integrationId] }))[0];
      console.log(
        "writeReconciled:",
        JSON.stringify({
          updated: isWebHookIntegration(reconciled) && reconciled.integrationParameters.url === nextUrl,
        }),
      );
      throw error;
    }

    // Шаг 12. Отдельное чтение подтверждает точный ожидаемый URL и рост версии.
    // Сравниваем все соседние предметные поля; исключаем только штатно меняющийся root meta.
    const after = (await client.integrations.list({ integrationIds: [integrationId] }))[0];
    if (!isWebHookIntegration(after)) {
      throw new Error("Readback не вернул WebHook");
    }
    const { meta: _beforeMeta, ...beforeFields } = current;
    const { meta: _afterMeta, ...afterFields } = after;
    if (
      !isDeepStrictEqual(afterFields, {
        ...beforeFields,
        integrationParameters: { ...current.integrationParameters, url: EXPECTED_URL },
      }) ||
      versionOf(after) <= versionOf(current)
    ) {
      throw new Error("CAS/readback не подтвердил точный URL и сохранность соседних данных");
    }
    console.log("CAS/exact URL/events/RID/neighbor fields readback: OK");

    // Шаг 13. Читаем интеграции второй услуги заново: общий объект уже содержит новый ключ.
    // No-op проверяется до OLD-фильтра; версия и снимок прежние, rotation PUT по-прежнему один.
    const secondService = await client.services.get(serviceIds[1]!);
    const repeated = (await client.integrations.list({ integrationIds: secondService.integrationIds }))[0];
    if (
      !isWebHookIntegration(repeated) ||
      repeated.id !== integrationId ||
      replacementUrl(repeated.integrationParameters.url, NEW_TOKEN, OLD_TOKEN) !== repeated.integrationParameters.url ||
      !isDeepStrictEqual(repeated, after) ||
      rotationPuts !== 1
    ) {
      throw new Error("Повторная встреча не дала no-op без PUT");
    }
    console.log("secondService/no-op: total rotation PUT=1, readback OK");
  } catch (error) {
    // Сохраняем первичную ошибку до очистки. ID/temporaryName помогают проверить свои данные;
    // исключение с URL или секретами целиком в журнал не выводим.
    failure = error;
    console.error("scenarioFailed: проверьте temporaryName/ID; автоматического повтора нет");
  }

  // Шаг 14. Очищаем только свои подтверждённые объекты в порядке зависимостей:
  // обе привязки → общая конфигурация → две услуги.
  // Даже после неизвестного PUT используем свежие GET; при неизвестном чтении очистка останавливается.
  try {
    for (const serviceId of serviceIds) {
      // 14.1. У каждой услуги очищаем список связей с её текущей версией.
      // Следующий GET должен подтвердить отвязку до удаления общей интеграции.
      const service = await client.services.get(serviceId);
      await client.services.updateIntegrations(serviceId, [], {
        versionToCheck: versionOf(service),
        isNeedAnnouncement: false,
      });
      const detached = await client.services.get(serviceId);
      if (detached.integrationIds?.length) {
        throw new Error("Отвязка услуги не подтверждена");
      }
    }
    if (integrationId) {
      // 14.2. Читаем актуальную версию своей конфигурации и удаляем её с CAS.
      const hook = (await client.integrations.list({ integrationIds: [integrationId] }))[0];
      if (!isWebHookIntegration(hook)) {
        throw new Error("Нет снимка для удаления интеграции");
      }
      try {
        await client.integrations.delete(integrationId, {
          versionToCheck: versionOf(hook),
          isNeedAnnouncement: false,
        });
      } catch {
        // Не повторяем DELETE: includeDeleted ниже устанавливает фактическое состояние.
      }

      // Серверный active list удалённого ID возвращает ошибку; includeDeleted:true позволяет
      // увидеть отметку Marked/Deleted. Проверяем также точный ID, а не только успешный ответ.
      const tombstones = await client.integrations.list({ integrationIds: [integrationId], includeDeleted: true });
      const tombstone = tombstones[0];
      if (
        tombstones.length !== 1 ||
        tombstone?.id !== integrationId ||
        (tombstone.meta?.deleteState !== DeleteState.Marked && tombstone.meta?.deleteState !== DeleteState.Deleted)
      ) {
        throw new Error("Удаление интеграции не подтверждено");
      }
      console.log("integrationDeletedReadback: OK");
    }
    for (const serviceId of serviceIds) {
      // 14.3. Удаляем каждую временную услугу по свежей версии, без каскада и pinned-элементов.
      const service = await client.services.get(serviceId);
      try {
        await client.services.delete(serviceId, {
          versionToCheck: versionOf(service),
          isNeedAnnouncement: false,
        });
      } catch {
        // Только независимое чтение подтверждает удаление после неизвестного ответа.
      }

      // После DELETE независимо подтверждаем Marked/Deleted или HTTP 404.
      // Иной отказ чтения оставляет результат неизвестным и прерывает очистку.
      let deleted = false;
      try {
        const tombstone = await client.services.get(serviceId, { includeDeleted: true });
        deleted =
          tombstone.meta?.deleteState === DeleteState.Marked || tombstone.meta?.deleteState === DeleteState.Deleted;
      } catch (error) {
        deleted = error instanceof TorrowSdkError && error.http?.status === 404;
      }
      if (!deleted) {
        throw new Error("Удаление услуги не подтверждено");
      }
      console.log("serviceDeletedReadback:", serviceId);
    }
  } catch (error) {
    // Ошибку очистки отмечаем отдельно и не подменяем ею уже сохранённую ошибку сценария.
    console.error("cleanupFailed: требуется ручная проверка выданных ID");
    failure ??= error;
  }

  // Шаг 15. OK означает успешную демонстрацию и подтверждённую очистку всех своих объектов.
  // Иначе передаём ошибку в финальный безопасный обработчик и завершаемся с ненулевым кодом.
  if (failure) {
    throw failure;
  }
  console.log("wappi-api-token-update — OK");
}

main().catch((error: unknown) => {
  // Выводим только безопасную категорию, без исходного исключения, URL и токенов.
  console.error(
    "wappi-api-token-update — FAILED",
    error instanceof TorrowSdkError ? error.category : "ScenarioFailure",
  );
  process.exitCode = 1;
});
