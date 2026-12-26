/**
 * Две временные услуги и один общий ресурс: адресно изменить одну связь, проверить no-op,
 * удалить её и сохранить вторую. Live-запуск создаёт данные; запускать только осознанно.
 */
import { type ServiceItem, ServiceType, TorrowSdkEffectState, TorrowSdkError, UsageType } from "@torrow/sdk-client";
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
    // Одинаковый usageType необходим для обеих групп одного Resource.
    const start = new Date();
    start.setUTCDate(start.getUTCDate() + 1);
    start.setUTCHours(9, 0, 0, 0);
    const end = new Date(start);
    end.setUTCHours(18, 0, 0, 0);
    const services: ServiceItem[] = [];
    const groupIds: string[] = [];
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
      services.push(service);
      groupIds.push(built.resourceGroupIds.room);
    }

    // Оба соседа должны существовать до адресной операции: пустой raw список неоднозначен.
    const created = await client.resources.create(
      ResourceBuilder.create({ name: resourceName, usageType: UsageType.Rent })
        .attachToService(services[0]!, groupIds[0]!)
        .attachToService(services[1]!, groupIds[1]!)
        .build().body,
      { profileId },
    );
    resourceId = created.id ?? undefined;
    if (!resourceId) {
      throw new Error("Созданный ресурс не содержит ID.");
    }

    // Отдельное чтение фиксирует соседа, root-поля и версию для явного CAS.
    const baseline = await client.resources.get(resourceId);
    const neighbour = baseline.serviceDescriptions?.find((link) => link.id === services[1]!.id);
    const version = baseline.meta?.version;
    if (!neighbour || !version || baseline.serviceDescriptions?.length !== 2) {
      throw new Error("Ресурс не вернул две связи и версию.");
    }

    // SDK вычисляет полный список из собственного raw GET и подтверждает один CAS PUT.
    const changed = await client.resources.upsertServiceLink(
      resourceId,
      services[0]!.id!,
      groupIds[0]!,
      { usageAmount: 2 },
      { versionToCheck: version },
    );
    if (!changed.changed || changed.binding?.usageAmount !== 2) {
      throw new Error("Связь не была подтверждена ACK.");
    }
    console.log("Изменена одна связь:", JSON.stringify({ resourceId, version: changed.item.meta?.version }));

    // Повтор тех же полей должен вернуть полный GET-снимок без PUT.
    const noOp = await client.resources.upsertServiceLink(resourceId, services[0]!.id!, groupIds[0]!, {
      usageAmount: 2,
    });
    if (noOp.changed) {
      throw new Error("Повторная запись не дала no-op.");
    }
    console.log("Повтор без изменения: OK");

    // Удаляем лишь первую пару; вторая остаётся для доказуемого непустого ACK.
    const removed = await client.resources.removeServiceLink(resourceId, services[0]!.id!, groupIds[0]!);
    if (!removed.changed || removed.binding !== null) {
      throw new Error("Удаление связи не подтверждено ACK.");
    }
    const read = await client.resources.get(resourceId);
    if (
      read.serviceDescriptions?.length !== 1 ||
      JSON.stringify(read.serviceDescriptions[0]) !== JSON.stringify(neighbour) ||
      read.name !== baseline.name ||
      read.usageType !== baseline.usageType
    ) {
      throw new Error("Повторное чтение не подтвердило сохранение соседа и root-полей.");
    }
    console.log("Соседняя связь и root-поля сохранены: OK");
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
