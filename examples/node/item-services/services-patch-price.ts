/**
 * Временная услуга: замена цен, сохранение RID и полная очистка через null и пустой settings.
 * Создаёт и удаляет свой элемент; сессия — через общий auth helper (env только для auth).
 * Первый диапазон не содержит rid: типизированный фасад создаёт его перед записью, не меняя `priceInfo`.
 * Второй заранее получает `generateRid()`, чтобы идентичность была стабильной между вызовами.
 * Сообщения показывают пройденные шаги и итог; при отказе автоматических retry/cleanup нет.
 */
import { strict as assert } from "node:assert";
import {
  generateRid,
  type ServiceItemForCreateOrUpdate,
  TorrowSdkError,
  TorrowSdkEffectState,
  type ServiceItemPatch,
  type ItemPricePatchInfo,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";
import { assertGeneratedRid, assertPreservedRid, assertRidWasNotAdded } from "../_shared/assert-rid.js";

const explicitPriceScheduleRid = generateRid();

const priceInfo: ItemPricePatchInfo = {
  settings: [
    {
      priceProperties: { salePrice: 1000, currencyCode: "RUB" },
      schedule: {
        scheduleRanges: [
          {
            beginning: new Date("2030-10-14T08:00:00Z"),
            ending: new Date("2030-10-14T12:00:00Z"),
          },
        ],
      },
    },
    {
      priceProperties: { salePrice: 1200, currencyCode: "RUB" },
      schedule: {
        scheduleRanges: [
          {
            rid: explicitPriceScheduleRid,
            beginning: new Date("2030-10-14T12:00:00Z"),
            ending: new Date("2030-10-14T18:00:00Z"),
          },
        ],
      },
    },
  ],
};

const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK price patch (temp)",
  description: "Соседнее описание сохраняется при очистке цены",
  needApproval: true,

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
};

const pricePatch: ServiceItemPatch = { priceInfo };
const remaining: ServiceItemPatch = { priceInfo: { settings: priceInfo.settings.slice(1) } };
const clearWithNull: ServiceItemPatch = { priceInfo: null };
const clearWithEmptySettings: ServiceItemPatch = { priceInfo: { settings: [] } };

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/services-patch-price" });
  console.log("Открыть сессию: OK");

  // Использовать профиль по умолчанию; при отсутствии серверной настройки SDK выбирает доступный запасной профиль.
  const profileId = (await client.user.profiles.getDefault())?.id;
  if (!profileId) {
    throw new Error("Не удалось получить профиль по умолчанию для временной услуги");
  }
  console.log("Получить профиль по умолчанию: OK");

  // Создать временную услугу.
  const created = await client.services.create(serviceDraft, { profileId });
  if (!created.id) {
    throw new Error("Create не вернул ID услуги");
  }
  const itemId = created.id;
  console.log("Создать временную услугу:", JSON.stringify({ itemId }));

  try {
    // Полная замена ценовой области; SDK не вычисляет цену или налог.
    // Установить цены и расписания.
    const priced = await client.services.patch(itemId, pricePatch);
    const generatedPriceScheduleRid = priced.item.priceInfo?.settings?.[0]?.schedule?.scheduleRanges?.[0]?.rid;
    assertGeneratedRid(generatedPriceScheduleRid, "service.priceInfo.settings[0].schedule.scheduleRanges[0]");
    assertPreservedRid(
      priced.item.priceInfo?.settings?.[1]?.schedule?.scheduleRanges?.[0]?.rid,
      explicitPriceScheduleRid,
      "service.priceInfo.settings[1].schedule.scheduleRanges[0]",
    );
    assertRidWasNotAdded(
      priceInfo.settings[0]?.schedule?.scheduleRanges?.[0]?.rid,
      "service price draft.settings[0].schedule.scheduleRanges[0]",
    );
    console.log("Установить цены и расписания: OK");

    // Для логического редактирования переносим подтверждённый RID в новое write-тело: исходный draft SDK не мутировал.
    const firstSetting = priceInfo.settings[0];
    const firstRange = firstSetting?.schedule?.scheduleRanges?.[0];
    if (!firstSetting || !firstRange) {
      throw new Error("В исходном примере отсутствует первая ценовая настройка расписания");
    }
    const replacement: ServiceItemPatch = {
      priceInfo: {
        settings: [
          {
            ...firstSetting,
            priceProperties: { salePrice: 1100, currencyCode: "RUB" },
            schedule: { scheduleRanges: [{ ...firstRange, rid: generatedPriceScheduleRid }] },
          },
          ...priceInfo.settings.slice(1),
        ],
      },
    };

    // Передаём весь список: заменяем первую цену, сохраняя её расписание и последующие записи.
    // Заменить первую цену с сохранением расписаний.
    const replaced = await client.services.patch(itemId, replacement);
    assert.equal(replaced.item.priceInfo?.settings?.length, 2);
    assert.equal(replaced.item.priceInfo?.settings?.[0]?.priceProperties?.salePrice, 1100);
    assertPreservedRid(
      replaced.item.priceInfo?.settings?.[0]?.schedule?.scheduleRanges?.[0]?.rid,
      generatedPriceScheduleRid,
      "replaced service.priceInfo.settings[0].schedule.scheduleRanges[0]",
    );
    assertPreservedRid(
      replaced.item.priceInfo?.settings?.[1]?.schedule?.scheduleRanges?.[0]?.rid,
      explicitPriceScheduleRid,
      "replaced service.priceInfo.settings[1].schedule.scheduleRanges[0]",
    );

    console.log(
      "Заменить первую цену с сохранением расписаний:",
      JSON.stringify({ changed: replaced.changed, settingsCount: replaced.item.priceInfo?.settings?.length }),
    );

    // Удаление одной записи — полная замена массива одним оставшимся элементом.
    // Удалить первую ценовую запись и сохранить идентичность второй.
    const reduced = await client.services.patch(itemId, remaining);
    if (reduced.item.priceInfo?.settings?.length !== 1) {
      throw new Error("Ответ patch не подтвердил удаление первой ценовой записи");
    }
    assertPreservedRid(
      reduced.item.priceInfo.settings[0]?.schedule?.scheduleRanges?.[0]?.rid,
      explicitPriceScheduleRid,
      "service.priceInfo.settings[0].schedule.scheduleRanges[0] after removal",
    );
    console.log("Удалить первую ценовую запись: OK");

    // Независимо прочитать результат и проверить оставшуюся настройку перед удалением временного item.
    const observed = await client.services.get(itemId);
    const version = observed.meta?.version;
    if (!version) {
      throw new Error("Нет подтверждённой версии для удаления временной услуги");
    }
    if (observed.priceInfo?.settings?.length !== 1) {
      throw new Error("Независимое чтение не подтвердило одну оставшуюся ценовую настройку");
    }
    assertPreservedRid(
      observed.priceInfo.settings[0]?.schedule?.scheduleRanges?.[0]?.rid,
      explicitPriceScheduleRid,
      "service read.priceInfo.settings[0].schedule.scheduleRanges[0]",
    );
    console.log("Независимо проверить оставшуюся цену и RID:", JSON.stringify({ version }));

    // Полная очистка — штатный facade API. SDK исключает старый root alias из полного CAS PUT.
    await client.services.patch(itemId, clearWithNull, { versionToCheck: version });
    const afterNull = await client.services.get(itemId);
    assert.ok(afterNull.priceInfo == null, "Отдельный GET должен подтвердить отсутствие ценовой области после null");
    assert.equal(afterNull.name, serviceDraft.name);
    assert.equal(afterNull.description, serviceDraft.description);
    assert.equal(afterNull.needApproval, serviceDraft.needApproval);
    console.log("Полностью очистить цену через priceInfo:null и проверить соседние поля: OK");

    // Восстанавливаем одну собственную цену, чтобы проверить второй способ на непустом состоянии, а не на no-op.
    await client.services.patch(itemId, remaining);
    const restored = await client.services.get(itemId);
    assert.equal(restored.priceInfo?.settings?.length, 1);
    assertPreservedRid(
      restored.priceInfo?.settings?.[0]?.schedule?.scheduleRanges?.[0]?.rid,
      explicitPriceScheduleRid,
      "restored service.priceInfo.settings[0].schedule.scheduleRanges[0]",
    );
    const restoredVersion = restored.meta?.version;
    if (!restoredVersion) {
      throw new Error("Нет версии восстановленной услуги для второй очистки");
    }

    // Пустой settings — тот же запрос полной очистки; адаптер Service преобразует его в серверное priceInfo:null.
    await client.services.patch(itemId, clearWithEmptySettings, { versionToCheck: restoredVersion });
    const afterEmpty = await client.services.get(itemId);
    assert.ok(afterEmpty.priceInfo == null, "Отдельный GET должен подтвердить отсутствие цены после settings:[]");
    assert.equal(afterEmpty.name, serviceDraft.name);
    assert.equal(afterEmpty.description, serviceDraft.description);
    assert.equal(afterEmpty.needApproval, serviceDraft.needApproval);
    console.log("Полностью очистить цену через settings:[] и проверить соседние поля: OK");

    // Уже очищенная услуга не требует нового PUT; результат no-op содержит свежую GET-версию для удаления.
    const unchanged = await client.services.patch(itemId, clearWithNull);
    assert.equal(unchanged.changed, false, "Повторная очистка должна быть no-op");
    const cleanupVersion = unchanged.item.meta?.version;
    if (!cleanupVersion) {
      throw new Error("Нет подтверждённой версии для удаления очищенной услуги");
    }
    console.log("Повторная очистка без PUT: OK");

    // Удалить временную услугу.
    const deletedCount = await client.services.delete(itemId, {
      versionToCheck: cleanupVersion,
    });
    if (deletedCount !== 1) {
      throw new Error("Ожидалось удаление одного временного элемента, удалено: " + deletedCount);
    }
    console.log("Удалить временную услугу:", JSON.stringify({ deletedCount }));
    console.log("services-patch-price: все шаги выполнены, временный элемент удалён — OK");
  } catch (cause: unknown) {
    // После отказа читаем состояние без повторения записи; неизвестный исход не разрешает слепой cleanup.
    try {
      const state = await client.services.get(itemId);
      console.error(
        "Состояние временной услуги после остановки:",
        JSON.stringify({
          itemId,
          version: state.meta?.version,
          settingsCount: state.priceInfo?.settings?.length ?? 0,
        }),
      );
    } catch {
      console.error(`Не удалось прочитать состояние временной услуги ${itemId}; проверьте его перед удалением.`);
    }
    throw cause;
  }
}

void main().catch((cause: unknown) => {
  console.error("services-patch-price: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());

    // Пояснение предназначено для человека; optional-поле не заменяет category/effects для решений.
    console.error(cause.publicMessage ?? "Не удалось выполнить операцию с услугой.");
    if (cause.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error("Прочитайте состояние перед новым решением о записи: исход последнего PUT неизвестен.");
    }
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }

  // Пример не продолжает цепочку/cleanup автоматически после ошибки неизвестного исхода.
  process.exitCode = 1;
});
