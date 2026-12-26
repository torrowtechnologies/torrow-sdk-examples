/**
 * Создать услугу салона с двумя ресурсными группами и базовым набором уведомлений, создать и изменить ресурсы
 * через builders, проверить связи и удалить только сущности текущего запуска.
 */
import {
  type ServiceItemForCreateOrUpdate,
  type ResourceItemForCreateOrUpdate,
  getResourceGroupIdFromStep,
  getServiceType,
  ServiceType,
  UsageType,
} from "@torrow/sdk-client";
import { CaseActionPresets, ResourceBuilder, ServiceBuilder } from "@torrow/sdk-client/builders";
import { defaultCaseActionPresetTexts } from "@torrow/sdk-case-action-texts";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

const haircutDraft: ResourceItemForCreateOrUpdate = {
  name: "Мужская стрижка",
  usageType: UsageType.Specification,
  duration: 1800,
  priceInfo: { settings: [{ priceProperties: { currencyCode: "RUB", salePrice: 1500 } }] },
};

const annaDraft: ResourceItemForCreateOrUpdate = {
  name: "Анна",
  usageType: UsageType.Rent,

  // Приложение Torrow сохраняет totalAmount вместе с остальными значениями формы — пример задаёт те же.
  amountProperties: {
    measure: 0,
    totalAmount: 1,
    firstValue: 1,
    plusStep: 1,
    minusStep: 1,
    digitsInMeasure: 0,
  },
};

const ivanDraft: ResourceItemForCreateOrUpdate = {
  name: "Иван",
  usageType: UsageType.Rent,
  amountProperties: {
    measure: 0,
    totalAmount: 1,
    firstValue: 1,
    plusStep: 1,
    minusStep: 1,
    digitsInMeasure: 0,
  },
};

async function main(): Promise<void> {
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/service-create-with-resources",
  });
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один профиль пользователя.");
  }

  let serviceId: string | undefined;
  const resourceIds: string[] = [];
  try {
    // Расписание задаётся сразу в теле услуги; builder не выполняет HTTP-запросов.
    const beginning = new Date();
    beginning.setUTCDate(beginning.getUTCDate() + 1);
    beginning.setUTCHours(9, 0, 0, 0);
    const ending = new Date(beginning);
    ending.setUTCHours(18, 0, 0, 0);

    // ServiceBuilder согласованно формирует группы ресурсов и шаги формы записи.
    // key — локальное имя группы, по которому после build можно получить её groupId.
    const serviceDraft: ServiceItemForCreateOrUpdate = {
      name: "SDK салон с ресурсами",
      schedule: { scheduleRanges: [{ name: "Рабочий день", beginning, ending }] },

      // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
      participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
    };
    const built = ServiceBuilder.create(serviceDraft)
      .withType(ServiceType.RegisterOnTime, { defaultDuration: 1800 })
      .addResourceStep({
        key: "haircut",
        groupName: "Вид стрижки",
        usageType: UsageType.Specification,
      })
      .addResourceStep({
        key: "master",
        groupName: "Мастер",
        usageType: UsageType.Rent,
      })
      .addTimeStep()

      // Уведомления заказа задаются явно: SDK не подставляет действия при создании услуги.
      .withCaseActions(CaseActionPresets.base({ languages: ["ru", "en"], texts: defaultCaseActionPresetTexts }))
      .build();

    // Весь граф настройки услуги сохраняется одним запросом.
    const service = await client.services.create(built.body, { profileId });
    serviceId = service.id ?? undefined;
    if (!serviceId) {
      throw new Error("Созданная услуга не содержит id.");
    }
    console.log("service:", JSON.stringify(summarizeExampleResult(service)));

    // Эти id были записаны builder-ом и в resourceGroupList, и в соответствующие шаги.
    const haircutGroupId = built.resourceGroupIds.haircut;
    const masterGroupId = built.resourceGroupIds.master;
    for (const groupId of [haircutGroupId, masterGroupId]) {
      if (!service.resourceGroupList?.some((group) => group.groupId === groupId)) {
        throw new Error(`Сервер не вернул ресурсную группу ${groupId}.`);
      }
    }

    // Новый ресурс можно связать с услугой до create: build().body уже содержит
    // канонический serviceDescriptions для выбранной группы.
    const haircut = await client.resources.create(
      ResourceBuilder.create(haircutDraft).attachToService(service, haircutGroupId).build().body,
      { profileId, parentId: serviceId },
    );
    if (!haircut.id) {
      throw new Error("Созданный вид стрижки не содержит id.");
    }
    resourceIds.push(haircut.id);

    // Один ResourceBuilder может аналогично собрать ресурс с любыми его полями.
    const anna = await client.resources.create(
      ResourceBuilder.create(annaDraft).attachToService(service, masterGroupId).build().body,
      { profileId, parentId: serviceId },
    );
    if (!anna.id) {
      throw new Error("Созданный мастер Анна не содержит id.");
    }
    resourceIds.push(anna.id);

    // Существующий ресурс сначала создаём без связи с услугой.
    const ivan = await client.resources.create(ivanDraft, { profileId });
    if (!ivan.id) {
      throw new Error("Созданный мастер Иван не содержит id.");
    }
    resourceIds.push(ivan.id);

    // from клонирует прочитанный ресурс. Повторный attach для той же пары
    // serviceId + resourceGroupId обновляет связь и не создаёт дубликат.
    const { body: ivanUpdate } = ResourceBuilder.from(ivan)
      .attachToService(service, masterGroupId)
      .attachToService(service, masterGroupId)
      .build();

    // update берёт id ресурса из ivanUpdate.id, отдельный аргумент id не нужен.
    await client.resources.update(ivanUpdate, { profileId });

    // Далее пример читает данные с сервера и проверяет созданную конфигурацию.
    const read = await client.services.get(serviceId);
    if (getServiceType(read) !== ServiceType.RegisterOnTime) {
      throw new Error("Сохранённая услуга имеет неожиданный тип.");
    }
    const stepGroupIds = read.stepDescriptionList
      ?.map(getResourceGroupIdFromStep)
      .filter((id): id is string => Boolean(id));
    if (stepGroupIds?.join(",") !== [haircutGroupId, masterGroupId].join(",")) {
      throw new Error("Порядок ресурсных шагов или их group id изменился.");
    }

    // Базовый набор из builder сохранён целиком: 11 действий, каждому сервер присвоил rid.
    const savedActions = read.caseActionList ?? [];
    if (savedActions.length !== 11 || savedActions.some((action) => !action.rid)) {
      throw new Error("Действия заказа из builder сохранены не полностью.");
    }

    const [annaRead, ivanRead] = await Promise.all([client.resources.get(anna.id), client.resources.get(ivan.id)]);
    if (
      annaRead.amountProperties?.totalAmount !== 1 ||
      annaRead.amountProperties.firstValue !== 1 ||
      annaRead.amountProperties.plusStep !== 1 ||
      annaRead.amountProperties.minusStep !== 1 ||
      annaRead.amountProperties.digitsInMeasure !== 0
    ) {
      throw new Error("AmountProperties мастера не сохранились с ожидаемыми значениями.");
    }
    const ivanBindings = ivanRead.serviceDescriptions?.filter(
      (item) => item.id === serviceId && item.resourceGroupId === masterGroupId,
    );
    if (ivanBindings?.length !== 1) {
      throw new Error("Повторная привязка создала дубликат.");
    }

    const [haircuts, masters] = await Promise.all([
      client.services.getServiceResources(serviceId, { resourceGroupId: haircutGroupId }),
      client.services.getServiceResources(serviceId, { resourceGroupId: masterGroupId }),
    ]);
    if (!haircuts.some((item) => item.name === "Мужская стрижка")) {
      throw new Error("Услуга не вернула ресурс «Мужская стрижка».");
    }
    if (!masters.some((item) => item.name === "Анна") || !masters.some((item) => item.name === "Иван")) {
      throw new Error("Услуга не вернула обоих мастеров.");
    }
    console.log("Связи услуги и трёх ресурсов проверены успешно.");
  } finally {
    // Очистка выполняется и при ошибке проверки, чтобы пример не оставлял тестовые данные.
    for (const resourceId of [...resourceIds].reverse()) {
      try {
        await client.resources.delete(resourceId);
      } catch (error) {
        console.error(`cleanup resource ${resourceId}:`, error);
      }
    }
    if (serviceId) {
      try {
        await client.services.delete(serviceId);
      } catch (error) {
        console.error(`cleanup service ${serviceId}:`, error);
      }
    }
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
