/**
 * Автовыбор и «любой ресурс» в мастере записи: видимый шаг автовыбора и группа поздней привязки.
 * Сценарий: услуга с видимым шагом «Мастер» (`AutoChoiceResource`, лимиты 1/1) и шагом «Кабинет»
 * (`bookingProperties`) → `isAnyResourceAllowed` по обеим группам → запись с ответом `{ any: true }` на оба шага →
 * состав заказа (мастера назначил сервер, кабинет — строка без ресурса) → отмена → запись с конкретным мастером
 * (кабинет — «любой») → состав заказа → отмена и очистка.
 * Запуск: npx tsx --env-file=.env examples/node/booking/via-wizard/auto-choice-resource.ts
 */
import { isAnyResourceAllowed, type BookingWizardSession, type TorrowClient } from "@torrow/sdk-client";
import { bookViaWizard } from "../../_shared/book-via-wizard.js";
import {
  autoChoiceResourceAnyPlan,
  autoChoiceResourceConcretePlan,
  autoChoiceResourceSpec,
} from "../../_shared/demo-service-specs/auto-choice-resource.js";
import {
  createDemoService,
  deleteDemoService,
  requireExampleId,
  type CreatedDemoService,
} from "../../_shared/demo-service.js";
import { openExampleAuthSession } from "../../_shared/session-otp-chain.js";

/** Id группы spec по ключу. */
function groupIdOf(created: CreatedDemoService, key: string): string {
  const id = created.groupIds.get(key);
  if (!id) {
    throw new Error(`Группа ${key} не создана.`);
  }

  return id;
}

/** Id ресурсов группы spec. */
function resourceIdsOf(created: CreatedDemoService, groupKey: string): string[] {
  return [...created.resources.values()]
    .filter((entry) => entry.resource.groupKey === groupKey)
    .map((entry) => requireExampleId(entry.item, entry.resource.key));
}

/**
 * Выбор записи в сессии: у групп из `anyGroupKeys` — строка «любой ресурс» (мастер её не подставил сам, её прислал
 * хост), у остальных — ровно ожидаемый ресурс.
 */
function assertSelection(
  created: CreatedDemoService,
  session: BookingWizardSession,
  expected: { anyGroupKeys: readonly string[]; concrete: ReadonlyMap<string, string> },
): void {
  const rows = session.selection.resources ?? [];
  for (const key of expected.anyGroupKeys) {
    const groupRows = rows.filter((row) => row.resourceGroupId === groupIdOf(created, key));
    if (groupRows.length !== 1 || groupRows[0]?.any !== true || groupRows[0].resourceId != null) {
      throw new Error(`В выборе группы ${key} ожидалась одна строка «любой ресурс»: ${JSON.stringify(groupRows)}.`);
    }
  }
  for (const [key, resourceId] of expected.concrete) {
    const groupRows = rows.filter((row) => row.resourceGroupId === groupIdOf(created, key));
    if (groupRows.length !== 1 || groupRows[0]?.resourceId !== resourceId || groupRows[0].any === true) {
      throw new Error(`В выборе группы ${key} ожидался ресурс ${resourceId}: ${JSON.stringify(groupRows)}.`);
    }
  }
}

/** Группы, на шаг которых хост ответил «любой ресурс», по тому, как сервер хранит такую строку заказа. */
interface AnyGroupExpectation {
  /** Группы автовыбора (`AutoChoiceResource`): сервер сразу назначает один ресурс группы. */
  assignedGroupKeys: readonly string[];
  /** Группы поздней привязки (`bookingProperties`): сервер хранит строку без ресурса (`id: null`), ресурс назначат позже. */
  lateResourceBindingGroupKeys: readonly string[];
}

/**
 * Состав созданного заказа — ровно одна строка на группу с количеством 1: конкретный ресурс — в своей группе; у группы
 * автовыбора с ответом «любой ресурс» — ресурс этой группы, который назначил сервер; у группы поздней привязки — строка
 * без ресурса (живая проверка 2026-11-28).
 */
async function assertOrderComposition(
  client: TorrowClient,
  created: CreatedDemoService,
  caseId: string,
  expected: AnyGroupExpectation & { concrete: ReadonlyMap<string, string> },
): Promise<void> {
  const read = await client.cases.get(caseId);
  if (read.serviceId !== created.serviceId) {
    throw new Error("Заказ не связан с услугой примера.");
  }
  const actual = read.bookingResourceList ?? [];
  const rowsOf = (key: string) => actual.filter((entry) => entry.resourceGroupId === groupIdOf(created, key));
  for (const [key, resourceId] of expected.concrete) {
    const rows = rowsOf(key);
    if (rows.length !== 1 || rows[0]?.id !== resourceId || rows[0].amount !== 1) {
      throw new Error(`В заказе нет ресурса ${resourceId} группы ${key} с количеством 1: ${JSON.stringify(actual)}.`);
    }
  }
  const assigned: Record<string, string> = {};
  for (const key of expected.assignedGroupKeys) {
    const rows = rowsOf(key);
    const id = rows[0]?.id;
    if (rows.length !== 1 || !id || !resourceIdsOf(created, key).includes(id) || rows[0]?.amount !== 1) {
      throw new Error(`Сервер не назначил группе автовыбора ${key} один её ресурс: ${JSON.stringify(rows)}.`);
    }
    assigned[key] = id;
  }
  for (const key of expected.lateResourceBindingGroupKeys) {
    const rows = rowsOf(key);
    if (rows.length !== 1 || rows[0]?.id != null || rows[0]?.amount !== 1) {
      throw new Error(`Группа поздней привязки ${key} должна храниться строкой без ресурса: ${JSON.stringify(rows)}.`);
    }
  }
  console.log(
    JSON.stringify({ caseId, assignedByServer: assigned, lateResourceBinding: expected.lateResourceBindingGroupKeys }),
  );
}

async function main(): Promise<void> {
  // 1. Сессия и услуга: видимый шаг автовыбора «Мастер» и шаг «Кабинет» с поздней привязкой.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-ts/examples/bookings-auto-choice" });
  const created = await createDemoService(client, autoChoiceResourceSpec, { runId: String(Date.now()) });
  const caseIds: string[] = [];
  const cancelled = new Set<string>();

  try {
    // 2. Правило без HTTP: обе группы допускают «любой ресурс».
    for (const key of ["master", "room"]) {
      if (!isAnyResourceAllowed(created.service, groupIdOf(created, key))) {
        throw new Error(`isAnyResourceAllowed(${key}) = false, ожидалось true.`);
      }
    }

    // 3. Запись с ответом { any: true } на оба видимых шага: ресурсы подберёт сервер.
    const anyGroupKeys = ["master", "room"];
    const anyBooking = await bookViaWizard(client, created, autoChoiceResourceAnyPlan, {
      anyResourceGroupKeys: anyGroupKeys,
    });
    const anyCaseId = requireExampleId({ id: anyBooking.session.caseId }, "Заказ «любой ресурс»");
    caseIds.push(anyCaseId);
    assertSelection(created, anyBooking.session, { anyGroupKeys, concrete: new Map() });
    await assertOrderComposition(client, created, anyCaseId, {
      assignedGroupKeys: ["master"],
      lateResourceBindingGroupKeys: ["room"],
      concrete: new Map(),
    });

    // Отмена освобождает слот: вторая запись идёт на тот же первый свободный интервал.
    await client.cases.cancelCase(anyCaseId, { userMessage: "Проверка автовыбора ресурса SDK-примером" });
    cancelled.add(anyCaseId);

    // 4. Запись с конкретным мастером (Анна); кабинет — снова «любой».
    const annaId = requireExampleId(created.resources.get("anna")?.item ?? {}, "anna");
    const concreteBooking = await bookViaWizard(client, created, autoChoiceResourceConcretePlan, {
      anyResourceGroupKeys: ["room"],
    });
    const concreteCaseId = requireExampleId({ id: concreteBooking.session.caseId }, "Заказ с мастером");
    caseIds.push(concreteCaseId);
    const concrete = new Map([["master", annaId]]);
    assertSelection(created, concreteBooking.session, { anyGroupKeys: ["room"], concrete });
    await assertOrderComposition(client, created, concreteCaseId, {
      assignedGroupKeys: [],
      lateResourceBindingGroupKeys: ["room"],
      concrete,
    });

    await client.cases.cancelCase(concreteCaseId, { userMessage: "Проверка автовыбора ресурса SDK-примером" });
    cancelled.add(concreteCaseId);

    console.log(JSON.stringify({ result: "OK", serviceId: created.serviceId, caseIds }));
  } finally {
    // 5. Очистка: отменённые заказы удаляются, затем ресурсы и услуга.
    await deleteDemoService(client, created, { caseIds, alreadyCancelledCaseIds: cancelled });
  }
}

main().catch((error: unknown) => {
  console.error("booking via-wizard auto-choice-resource — FAILED");
  console.error(error);
  process.exit(1);
});
