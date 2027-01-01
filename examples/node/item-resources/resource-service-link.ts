/**
 * Привязать ресурс к двум услугам: первая связь, вторая, изменение количества, повтор без записи, снятие обеих.
 * Live-запуск создаёт данные; запускать только осознанно.
 */
import { CheckInScheduleType, ServiceType, TorrowSdkEffectState, TorrowSdkError, UsageType } from "@torrow/sdk-client";
import { ResourceBuilder, ServiceBuilder } from "@torrow/sdk-client/builders";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

const serviceNames: readonly [string, string] = ["SDK связь A", "SDK связь B"];
const resourceName: string = "SDK общий ресурс";
const scheduleRangeName: string = "Рабочий день";
const resourceGroupName: string = "Комната";

async function main(): Promise<void> {
  // Сессия нужна только для доступа к собственному профилю и временным элементам.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/resource-service-link" });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен профиль пользователя.");
  }

  const createdServiceIds: string[] = [];
  let resourceId: string | undefined;
  let hadPrimaryFailure = false;
  let primaryFailure: unknown;
  let skipCleanup = false;
  try {
    // Способ использования группы (Rent) должен совпадать с usageType ресурса, который к ней привязывают.
    const start = new Date();
    start.setUTCDate(start.getUTCDate() + 1);
    start.setUTCHours(9, 0, 0, 0);
    const end = new Date(start);
    end.setUTCHours(18, 0, 0, 0);
    const links: { serviceId: string; groupId: string }[] = [];
    for (const name of serviceNames) {
      const built = ServiceBuilder.create({
        name,
        schedule: { scheduleRanges: [{ name: scheduleRangeName, beginning: start, ending: end }] },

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
      createdServiceIds.push(service.id);
      if (!built.resourceGroupIds.room) {
        throw new Error("Созданная услуга не содержит группы.");
      }
      links.push({ serviceId: service.id, groupId: built.resourceGroupIds.room });
    }

    const [first, second] = links;
    if (!first || !second) {
      throw new Error("Для примера нужны две услуги.");
    }

    // Ресурс создаётся без услуг: связи добавляются отдельными вызовами.
    const created = await client.resources.create(
      ResourceBuilder.create({ name: resourceName, usageType: UsageType.Rent }).build().body,
      { profileId },
    );
    resourceId = created.id ?? undefined;
    if (!resourceId) {
      throw new Error("Созданный ресурс не содержит ID.");
    }

    // Первая связь: resourceIdList группы услуги для этого не нужен.
    const firstLink = await client.resources.upsertServiceLink(resourceId, first.serviceId, first.groupId, {
      usageAmount: 1,
    });
    if (!firstLink.changed || firstLink.binding?.usageAmount !== 1) {
      throw new Error("Первая связь не подтверждена.");
    }

    // Услуга принимает привязанный ресурс; без связи сервер ответил бы RESOURCE_IS_NOT_LINKED_TO_SERVICE.
    await client.services.getCheckInSchedule(first.serviceId, {
      resourceIdList: [{ resourceGroupId: first.groupId, resourceId, amount: 1 }],
      timePeriod: { from: start, to: end },
      type: CheckInScheduleType.FreeTimeSlots,
      take: 10,
    });
    console.log("Первая связь добавлена, услуга принимает ресурс: OK");

    // Вторая связь не затрагивает первую.
    const secondLink = await client.resources.upsertServiceLink(resourceId, second.serviceId, second.groupId, {
      usageAmount: 1,
    });
    const version = secondLink.item.meta?.version;
    if (!secondLink.changed || secondLink.item.serviceDescriptions?.length !== 2 || !version) {
      throw new Error("Вторая связь не подтверждена.");
    }

    // versionToCheck — версия, которую видел пользователь: если ресурс уже изменили, запись отклоняется.
    const changed = await client.resources.upsertServiceLink(
      resourceId,
      first.serviceId,
      first.groupId,
      { usageAmount: 2 },
      { versionToCheck: version },
    );
    if (!changed.changed || changed.binding?.usageAmount !== 2) {
      throw new Error("Изменение связи не подтверждено.");
    }
    console.log("Изменена одна связь:", JSON.stringify({ resourceId, version: changed.item.meta?.version }));

    // Повтор тех же полей ничего не записывает.
    const noOp = await client.resources.upsertServiceLink(resourceId, first.serviceId, first.groupId, {
      usageAmount: 2,
    });
    if (noOp.changed) {
      throw new Error("Повтор с теми же полями изменил ресурс.");
    }
    console.log("Повтор без изменения: OK");

    // Снимаем первую связь: вторая остаётся прежней.
    await client.resources.removeServiceLink(resourceId, first.serviceId, first.groupId);
    const afterFirst = await client.resources.get(resourceId);
    const remaining = afterFirst.serviceDescriptions ?? [];
    if (remaining.length !== 1 || remaining[0]?.id !== second.serviceId || remaining[0].usageAmount !== 1) {
      throw new Error("Повторное чтение не подтвердило сохранение второй связи.");
    }
    console.log("Вторая связь сохранена: OK");

    // Снимаем последнюю связь: ресурс остаётся без услуг.
    await client.resources.removeServiceLink(resourceId, second.serviceId, second.groupId);
    const unlinked = await client.resources.get(resourceId);
    if (unlinked.serviceDescriptions?.length) {
      throw new Error("Повторное чтение вернуло снятую связь.");
    }
    console.log("Ресурс больше не привязан к услугам: OK");
  } catch (error) {
    hadPrimaryFailure = true;
    primaryFailure = error;

    // Unknown требует отдельной сверки состояния; не удаляем затронутый граф автоматически.
    if (error instanceof TorrowSdkError) {
      skipCleanup = error.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown) ?? false;
      console.error(
        "Операция остановлена:",
        JSON.stringify({
          category: error.category,
          operation: error.operation,
          unknown: skipCleanup,
          resourceId,
          serviceIds: createdServiceIds,
        }),
      );
    }
  }

  // При неизвестном исходе записи состав связанного графа требует отдельной сверки.
  if (!skipCleanup) {
    let cleanupFailure: unknown;
    let canDeleteServices = resourceId === undefined;

    // Ресурс зависит от услуг: удаляем его первым и не трогаем услуги без подтверждения удаления.
    if (resourceId) {
      try {
        const deletedCount = await client.resources.delete(resourceId);
        if (deletedCount !== 1) {
          throw new Error("Удаление временного ресурса не подтверждено.");
        }
        canDeleteServices = true;
      } catch (error) {
        cleanupFailure = error;
      }
    }

    // Известный отказ отдельной Service не мешает попытке очистить остальных независимых соседей.
    if (canDeleteServices) {
      for (const serviceId of [...createdServiceIds].reverse()) {
        try {
          const deletedCount = await client.services.delete(serviceId);
          if (deletedCount !== 1) {
            throw new Error("Удаление временной услуги не подтверждено.");
          }
        } catch (error) {
          const unknownEffect =
            error instanceof TorrowSdkError &&
            error.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown);
          if (unknownEffect) {
            cleanupFailure = error;
            break;
          }
          cleanupFailure ??= error;
        }
      }
    }

    if (cleanupFailure !== undefined) {
      // Сообщаем безопасные ID и эффект, сохраняя первичную ошибку сценария, если она была.
      console.error(
        "Очистка остановлена:",
        JSON.stringify({
          category: cleanupFailure instanceof TorrowSdkError ? cleanupFailure.category : "UnexpectedError",
          unknown:
            cleanupFailure instanceof TorrowSdkError &&
            cleanupFailure.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown),
          resourceId,
          serviceIds: createdServiceIds,
        }),
      );
      if (!hadPrimaryFailure) {
        throw cleanupFailure;
      }
    } else if (resourceId || createdServiceIds.length > 0) {
      console.log("Временные элементы удалены: OK");
    }
  }

  if (hadPrimaryFailure) {
    throw primaryFailure;
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof TorrowSdkError
      ? error.publicMessage
      : error instanceof Error
        ? error.message
        : "Неизвестная ошибка.",
  );
  process.exitCode = 1;
});
