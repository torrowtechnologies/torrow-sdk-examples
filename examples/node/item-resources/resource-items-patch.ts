/**
 * Временный ресурс: количество, цена, надпись кнопки записи, настройки оплаты и no-op.
 * Создаёт и удаляет свой элемент; сессия — через общий auth helper (env только для auth).
 * Сообщения показывают пройденные шаги и итог; при отказе автоматических retry/cleanup нет.
 */
import {
  UsageType,
  PaymentProviderType,
  type ResourceItemForCreateOrUpdate,
  type ResourceItemPatch,
  type ResourcePaymentPatchProperties,
  TorrowSdkError,
  TorrowSdkEffectState,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const createDraft: ResourceItemForCreateOrUpdate = { name: "SDK resource patch (temp)", usageType: UsageType.Rent };

// Полная замена конфигурации: явно снимаем прежние сообщения и нумератор.
const paymentProperties: ResourcePaymentPatchProperties = {
  paymentProviderType: PaymentProviderType.Cash,
  parameters: { text: "Наличный расчёт", beforePayMessage: null, afterPayMessage: null },
  numeratorId: null,
  waitForConfirmation: false,
};
const repeatFields: ResourceItemPatch = { paymentProperties };

const fields: ResourceItemPatch = {
  name: "Ресурс тестового проекта",

  // Своя надпись кнопки записи на странице ресурса: не больше 50 символов (длину проверяет сервер);
  // null или пустая строка вернут стандартную надпись.
  buttonName: "Забронировать",

  // Объект заменяется целиком: явно задаём согласованные поля формы, SDK не дополняет их defaults.
  amountProperties: {
    measure: 0,
    totalAmount: 0,
    minAmount: 0,
    firstValue: 1,
    plusStep: 1,
    minusStep: 1,
    digitsInMeasure: 0,
    inventoryDate: new Date("2026-10-14T10:00:00.000Z"),
  },

  // Передаём полный список ценовых записей.
  priceInfo: { settings: [{ priceProperties: { salePrice: 0, currencyCode: "RUB" } }] },

  paymentProperties,
};

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/item-patch-resource" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Для временного элемента нужен профиль пользователя");
  }
  console.log("Выбрать профиль: OK");

  // Полученный ID относится только к созданной этим запуском временной сущности.
  // Создать временный элемент.
  const created = await client.resources.create(createDraft, { profileId });
  const itemId = created.id;
  if (!itemId) {
    throw new Error("Create не вернул ID временного элемента");
  }
  console.log("Создать временный элемент:", JSON.stringify({ itemId }));

  // Изменить поля: получить ответ patch.
  const result = await client.resources.patch(itemId, fields);

  // Возвращён настоящий ACK; changed сообщает о PUT, без автоматического readback.
  // Повтор той же конфигурации оплаты демонстрирует no-op без повторной записи.
  // Удаляем только после подтверждённых ответов.
  if (!result.item.name) {
    throw new Error("ACK не содержит имя временного элемента");
  }

  // Сервер сохранил надпись кнопки в том виде, в каком её передали.
  if (result.item.buttonName !== fields.buttonName) {
    throw new Error("ACK не содержит заданную надпись кнопки записи");
  }
  console.log(
    "Изменить поля: получить ответ patch:",
    JSON.stringify({ changed: result.changed, version: result.item.meta?.version }),
  );

  // Проверить no-op без повторной записи.
  const unchanged = await client.resources.patch(itemId, repeatFields);
  if (unchanged.changed) {
    throw new Error("Неизменная конфигурация оплаты не должна вызывать PUT");
  }
  console.log(
    "Проверить no-op без повторной записи:",
    JSON.stringify({ noOp: !unchanged.changed, version: unchanged.item.meta?.version }),
  );

  // Удалить временный элемент.
  const version = unchanged.item.meta?.version;
  if (!version) {
    throw new Error("Нет подтверждённой версии для удаления временного элемента");
  }
  const deletedCount = await client.resources.delete(itemId, {
    versionToCheck: version,
  });
  if (deletedCount !== 1) {
    throw new Error("Ожидалось удаление одного временного элемента, удалено: " + deletedCount);
  }
  console.log("Удалить временный элемент:", JSON.stringify({ deletedCount }));
  console.log("resource-items: все шаги выполнены, временный элемент удалён — OK");
}
main().catch((error: unknown) => {
  console.error("resource-items: выполнение остановлено — FAILED");
  if (error instanceof TorrowSdkError) {
    // Платёжные параметры и чувствительные детали не выводятся.
    console.error({ category: error.category, operation: error.operation, effects: error.effects });

    // Пояснение предназначено для человека; optional-поле не заменяет category/effects для решений.
    console.error(error.publicMessage ?? "Не удалось выполнить операцию с ресурсом.");
    if (error.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error("Исход записи неизвестен; повтор автоматически не выполняется.");
    }
  } else {
    console.error(error instanceof Error ? error.message : "Неизвестная ошибка.");
  }
  process.exitCode = 1;
});
