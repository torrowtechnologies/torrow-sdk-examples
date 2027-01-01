/**
 * Воспроизводит серверный отказ: Service меняется после чтения SDK, но до PUT Resource.
 * Сценарий создаёт две услуги и ресурс, проверяет неизменность ресурса после отказа и очищает граф.
 * @exampleMutates true
 */
import {
  ServiceType,
  TorrowClient,
  TorrowSdkEffectState,
  TorrowSdkError,
  TorrowSdkErrorCategory,
  UsageType,
} from "@torrow/sdk-client";
import { ResourceBuilder, ServiceBuilder } from "@torrow/sdk-client/builders";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

const scheduleRangeName = "Рабочий день";
const resourceGroupName = "Комната";
/** Код серверного InvalidArgument при несовпадении usageType группы и ресурса. */
const invalidArgumentApiCode = "311005";

async function main(): Promise<void> {
  const { client, session } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/resource-service-link-service-change",
  });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен профиль пользователя.");
  }

  const serviceIds: string[] = [];
  let resourceId: string | undefined;
  let uncertainServiceWrite = false;
  let uncertainResourceWrite = false;
  let primaryFailure: unknown;
  try {
    const beginning = new Date();
    beginning.setUTCDate(beginning.getUTCDate() + 1);
    beginning.setUTCHours(9, 0, 0, 0);
    const ending = new Date(beginning);
    ending.setUTCHours(18, 0, 0, 0);

    // Ресурс сразу привязан ко второй услуге: отказ не должен изменить эту связь. Первая пока не привязана.
    const services = [];
    const groupIds: string[] = [];
    for (const name of ["SDK меняемая услуга", "SDK опорная услуга"]) {
      const built = ServiceBuilder.create({
        name,
        schedule: { scheduleRanges: [{ name: scheduleRangeName, beginning, ending }] },

        // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
        participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
      })
        .withType(ServiceType.RegisterOnTime, { defaultDuration: 1800 })
        .addResourceStep({ key: "room", groupName: resourceGroupName, usageType: UsageType.Rent })
        .addTimeStep()
        .build();
      const service = await client.services.create(built.body, { profileId });
      if (!service.id) {
        throw new Error("Созданная услуга не содержит ID.");
      }
      serviceIds.push(service.id);
      if (!built.resourceGroupIds.room) {
        throw new Error("Созданная услуга не содержит группы.");
      }
      services.push(service);
      groupIds.push(built.resourceGroupIds.room);
    }
    const targetServiceId = serviceIds[0]!;
    const targetGroupId = groupIds[0]!;
    const created = await client.resources.create(
      ResourceBuilder.create({ name: "SDK ресурс для отказа", usageType: UsageType.Rent })
        .attachToService(services[1]!, groupIds[1]!)
        .build().body,
      { profileId },
    );
    resourceId = created.id ?? undefined;
    if (!resourceId) {
      throw new Error("Созданный ресурс не содержит ID.");
    }
    const baseline = await client.resources.get(resourceId);
    if (baseline.serviceDescriptions?.length !== 1 || !baseline.meta?.version) {
      throw new Error("Ресурс не вернул опорную связь и версию.");
    }

    // Отдаём SDK старый ответ GET Service только после подтверждённого изменения её usageType.
    // Не читаем и не логируем Authorization: отдельный клиент получает токен через TokenSession.
    let serviceChanged = false;
    const racingClient = new TorrowClient({
      userAgent: "torrow-sdk-example/resource-service-link-service-change-race",
      getAccessToken: () => session.getAccessToken(),
      fetch: async (url, init) => {
        const response = await fetch(url, init);
        if (
          !serviceChanged &&
          response.ok &&
          (init?.method ?? "GET") === "GET" &&
          new URL(String(url)).pathname === `/api/v1/services/${targetServiceId}`
        ) {
          uncertainServiceWrite = true;
          const before = await client.services.get(targetServiceId);
          const groups = before.resourceGroupList;
          if (!before.meta?.version || !groups?.some((group) => group.groupId === targetGroupId)) {
            throw new Error("Нет актуальной версии и группы меняемой услуги.");
          }
          await client.services.patch(
            targetServiceId,
            {
              resourceGroupList: groups.map((group) =>
                group.groupId === targetGroupId ? { ...group, usageType: UsageType.Sale } : group,
              ),
            },
            { versionToCheck: before.meta.version },
          );
          const after = await client.services.get(targetServiceId);
          if (after.resourceGroupList?.find((group) => group.groupId === targetGroupId)?.usageType !== UsageType.Sale) {
            throw new Error("Изменение группы Service не подтверждено чтением.");
          }
          serviceChanged = true;
          uncertainServiceWrite = false;
          console.log("Группа Service изменена после её GET для SDK: OK");
        }

        return response;
      },
    });

    uncertainResourceWrite = true;
    let refusal: unknown;
    try {
      await racingClient.resources.upsertServiceLink(resourceId, targetServiceId, targetGroupId, {});
    } catch (error) {
      refusal = error;
    }

    // Сервер отвечает HTTP 500 без известного имени ошибки → ServerFailure;
    // сам отказ узнаётся по коду сервера.
    if (
      !(refusal instanceof TorrowSdkError) ||
      refusal.category !== TorrowSdkErrorCategory.ServerFailure ||
      refusal.failureAt !== "WriteItem" ||
      !refusal.http ||
      refusal.http.apiCode !== invalidArgumentApiCode ||
      refusal.getSensitiveDetails().body == null ||
      !refusal.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown) ||
      !serviceChanged
    ) {
      throw refusal ?? new Error("Ожидался серверный отказ PUT Resource.");
    }
    console.log(
      "Серверный отказ дошёл до вызывающего:",
      JSON.stringify({ status: refusal.http.status, apiCode: refusal.http.apiCode, category: refusal.category }),
    );

    // HTTP-отказ после отправки SDK помечает как Unknown; отдельный GET подтверждает состояние.
    const afterRefusal = await client.resources.get(resourceId);
    if (
      afterRefusal.meta?.version !== baseline.meta.version ||
      JSON.stringify(afterRefusal.serviceDescriptions) !== JSON.stringify(baseline.serviceDescriptions) ||
      afterRefusal.name !== baseline.name
    ) {
      throw new Error("После серверного отказа Resource изменился.");
    }
    uncertainResourceWrite = false;
    console.log("Resource после отказа не изменился: OK");
  } catch (error) {
    primaryFailure = error;
  }

  if (uncertainServiceWrite || uncertainResourceWrite) {
    console.error(
      "Исход записи не подтверждён; автоматическая очистка остановлена:",
      JSON.stringify({ resourceId, serviceIds }),
    );
  } else {
    let cleanupFailure: unknown;
    let canDeleteServices = resourceId === undefined;
    if (resourceId) {
      try {
        const deleted = await client.resources.delete(resourceId);
        if (deleted !== 1) {
          throw new Error("Удаление временного ресурса не подтверждено.");
        }
        canDeleteServices = true;
      } catch (error) {
        cleanupFailure = error;
      }
    }
    if (canDeleteServices) {
      for (const serviceId of [...serviceIds].reverse()) {
        try {
          const deleted = await client.services.delete(serviceId);
          if (deleted !== 1) {
            throw new Error("Удаление временной услуги не подтверждено.");
          }
        } catch (error) {
          cleanupFailure ??= error;
          if (
            error instanceof TorrowSdkError &&
            error.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)
          ) {
            break;
          }
        }
      }
    }
    if (cleanupFailure) {
      console.error("Очистка не завершена:", JSON.stringify({ resourceId, serviceIds }));
      primaryFailure ??= cleanupFailure;
    } else if (resourceId || serviceIds.length > 0) {
      console.log("Временные элементы удалены: OK");
    }
  }
  if (primaryFailure) {
    throw primaryFailure;
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof TorrowSdkError
      ? JSON.stringify({ category: error.category, status: error.http?.status, apiCode: error.http?.apiCode })
      : error instanceof Error
        ? error.message
        : "Неизвестная ошибка.",
  );
  process.exitCode = 1;
});
