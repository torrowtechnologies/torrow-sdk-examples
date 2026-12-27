/**
 * Ответ сервера об ошибке (`TorrowSdkError.serverError`): повторная запись к мастеру на уже занятое время.
 * Мастер принимает одного клиента за раз, поэтому второй заказ на тот же интервал сервер отклоняет.
 * Из `_shared/` — обвязка: вход по `.env` (`openExampleAuthSession`), временный салон (`createDemoService` /
 * `deleteDemoService`) и сборка тела заказа (`bookViaOrderApi`, `buildOrderReqFromPlan`). Разбор ошибки — весь здесь.
 * Запуск: npx tsx --env-file=.env examples/node/errors/server-error-booking-conflict.ts
 * @exampleMutates true
 */
import assert from "node:assert/strict";
import {
  PaymentProviderEffectStep,
  TorrowSdkEffectState,
  TorrowSdkError,
  getServiceOrderConflictReason,
} from "@torrow/sdk-client";
import { createDemoService, deleteDemoService } from "../_shared/demo-service.js";
import { salonBookingPlan, salonSpec } from "../_shared/demo-service-specs/salon.js";
import { bookViaOrderApi, buildOrderReqFromPlan } from "../_shared/book-via-order-api.js";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

async function main(): Promise<void> {
  // Сессия и временный салон: услуга «стрижка» и мастера, каждый принимает одного клиента за раз.
  const { client } = await openExampleAuthSession({
    userAgent: "torrow-sdk-ts/examples/server-error-booking-conflict",
  });
  const created = await createDemoService(client, salonSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];

  try {
    // Первая запись к мастеру на первый свободный слот занимает его.
    const first = await bookViaOrderApi(client, created, salonBookingPlan);
    caseIds.push(first.caseId);
    assert.ok(first.timePeriod, "Заказ салона без интервала: повтор на то же время невозможен");
    console.log("Первая запись создана; повторяем запись к тому же мастеру на то же время.");

    // Тот же мастер и тот же интервал: тело собирается заново, без проверки свободных слотов на клиенте,
    // чтобы ограничение проверил сервер при создании заказа.
    const repeated = await buildOrderReqFromPlan(client, created, salonBookingPlan, { timePeriod: first.timePeriod });

    let rejection: TorrowSdkError | undefined;
    try {
      const unexpected = await client.services.createOrder(created.serviceId, repeated);

      // Неожиданно созданный заказ тоже временный: он попадёт в очистку.
      if (unexpected.order?.id) {
        caseIds.push(unexpected.order.id);
      }
    } catch (error) {
      // Отказ сервера приходит как TorrowSdkError; остальные исключения — не предмет примера.
      if (!(error instanceof TorrowSdkError)) {
        throw error;
      }
      rejection = error;
    }
    assert.ok(rejection, "Сервер неожиданно принял вторую запись на занятое время");

    // Ветвление — по стабильным признакам: category, http.apiErrorName или getServiceOrderConflictReason.
    const reason = getServiceOrderConflictReason(rejection);
    assert.ok(reason, `Ожидался конфликт доступности заказа, получено ${rejection.http?.apiErrorName ?? "без имени"}`);

    // Конфликт доступности сервер находит до первой записи: effect CreateOrder доказывает, что заказ не создан,
    // при любом HTTP-статусе (409, на прежних версиях сервера — 500). Можно сразу предложить другое время.
    const createOrder = rejection.getEffectState(PaymentProviderEffectStep.CreateOrder);
    assert.equal(createOrder, TorrowSdkEffectState.NotApplied, "Конфликт доступности: заказ не создан");

    // serverError — публичный ответ сервера: исходное имя, локализованный текст и трассировка.
    // Он предназначен для показа и логов; текст message не стоит использовать для ветвления.
    const serverError = rejection.serverError;
    assert.ok(serverError, "У HTTP-отказа шлюза Torrow должен быть serverError");
    assert.equal(serverError.name, rejection.http?.apiErrorName, "Имя сервера совпадает с известным SDK именем");
    assert.ok(serverError.message?.trim(), "Сервер прислал текст ошибки");

    // toJSON() содержит ответ сервера, поэтому обычное логирование ошибки его сохраняет.
    assert.deepEqual(rejection.toJSON().serverError, serverError);
    console.log(
      JSON.stringify(
        {
          category: rejection.category,
          status: rejection.http?.status,
          reason,
          createOrder,
          serverError: {
            code: serverError.code,
            name: serverError.name,
            message: serverError.message,
            traceIdentifier: serverError.traceIdentifier,
          },
        },
        null,
        2,
      ),
    );
    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    // Отмена и удаление своих заказов, затем ресурсов и услуги; ошибки очистки не скрывают первичную ошибку.
    await deleteDemoService(client, created, { caseIds });
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
