/**
 * Генерация отчёта — **`client.reports.generate`** / **`generateForProfile`**.
 *
 * OpenAPI: **`POST /api/v1/reports`** (query **`profileId`**) или **`POST /api/v1/reports/{profileId}`**.
 * Swagger описывает **`ReportProperties`** без subtypes; runtime требует **`discriminator`**
 * (`ServiceReportProperties`, `CaseReportProperties`, …).
 *
 * Сценарий: создать услугу → отчёт **`ServiceReportProperties`** (оба endpoint) → cleanup.
 * У свежего **`CaseItem`** часто нет **`GenerateCaseReport`** в `operationList`; у услуги
 * **`GenerateServiceReport`** есть у владельца.
 *
 * Требует аутентифицированную сессию.
 * Сессия: **`openExampleAuthSession`** (см. **`examples/node/_shared/README.md`**).
 */
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";
import {
  ReportDeliveryType,
  Discriminator,
  type GenerateReportReq,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { summarizeExampleResult } from "../_shared/log-example-result.js";

// Черновик временной услуги — объект, по которому строим отчёт
const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK reports-generate service",
  description: "Temp service for reports.generate example.",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

async function main(): Promise<void> {
  // Auth (openExampleAuthSession):
  // - appCredentials (Basic) для refresh/OTP; опциональны, если в файле уже есть access
  // - FileTokenStorage + deviceId/deviceType; connect → refresh или OTP (IMAP/stdin)
  // - готовый client: access-токен подставляется сам
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-example/83-reports-generate",
  });

  // Профиль нужен и для create услуги, и как profileId в generate / generateForProfile
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error(
      "Нужен хотя бы один Профиль пользователя (client.user.profiles.list пустой). Создай профиль в приложении.",
    );
  }

  let serviceId: string | undefined;
  try {
    // Создаём услугу: у владельца в operationList есть GenerateServiceReport
    const created = await client.services.create(serviceDraft, { profileId });
    serviceId = created.id ?? undefined;
    if (!serviceId) {
      throw new Error("services.create: нет id");
    }
    console.log("create service:", JSON.stringify(summarizeExampleResult(created)));

    // Период отчёта (±7 дней) — обязательное timePeriod у ServiceReportProperties
    const from = new Date(Date.now() - 7 * 86400e3);
    const to = new Date(Date.now() + 7 * 86400e3);

    // Тело GenerateReportReq: options (доставка) + properties (subtype + параметры)
    // discriminator обязателен — пустой {} даёт HTTP 500 на шлюзе
    const reportParameters: GenerateReportReq = {
      options: {
        reportDeliveryType: ReportDeliveryType.Link, // ссылка вместо Email
        language: "en",
        timeZone: "UTC",
      },
      properties: {
        discriminator: Discriminator.ServiceReportProperties,
        serviceId,
        timePeriod: { from, to },

        // флаги секций PDF; false — легче/быстрее рендер на пустой услуге
        includeOrders: false,
        includeUniqueResources: false,
        includeParticipants: false,
        includeAvatars: false,
      },
    };

    // POST /api/v1/reports?profileId=… — profileId в query
    const viaQuery = await client.reports.generate(reportParameters, { profileId });
    console.log("generate (query profileId):", JSON.stringify(summarizeExampleResult(viaQuery)));

    // POST /api/v1/reports/{profileId} — тот же контракт, profileId в path
    const viaPath = await client.reports.generateForProfile(profileId, reportParameters);
    console.log("generateForProfile:", JSON.stringify(summarizeExampleResult(viaPath)));
  } finally {
    // Cleanup: удаляем временную услугу даже при ошибке генерации
    if (serviceId) {
      const deleted = await client.services.delete(serviceId);
      console.log(`cleanup delete service: removed ${deleted} item(s)`);
    }
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
