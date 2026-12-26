/**
 * Временная услуга с базовым набором действий, тексты которого подставляет функция-источник из своего словаря.
 * Функция `CaseActionTextResolver` читает словарь переводов в коде (имитация i18n); ключи без перевода остаются
 * из каталога `defaultCaseActionPresetTexts`. Функция — слой замен настроек `CaseActionPresets.configure`, поверх
 * неё — объект замен вызова: он перекрывает словарь.
 * Создаёт услугу, независимо читает и сверяет сохранённые тексты, затем удаляет услугу.
 * Сессия — через общий auth helper (env только для auth). Услуга удаляется и при провале проверки; retry нет.
 * @exampleMutates true
 */
import {
  CaseActionPresetKey,
  type DeliveryChannel,
  findCaseActions,
  TorrowSdkEffectState,
  TorrowSdkError,
  type CaseAction,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import {
  CaseActionPresets,
  type CaseActionTextOverrides,
  type CaseActionTextResolver,
} from "@torrow/sdk-client/builders";
import { defaultCaseActionPresetTexts } from "@torrow/sdk-case-action-texts";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

/**
 * Словарь переводов приложения: язык → ключ действия набора → текст. Переведена только часть ключей: остальные
 * фразы функция не возвращает, и они остаются из каталога.
 */
const dictionary = new Map<string, Map<CaseActionPresetKey, string>>([
  [
    "ru",
    new Map([
      [CaseActionPresetKey.CustomerOrderReminder, "SDK-словарь: ждём вас {caseStartDate}, {casePlace}"],
      [CaseActionPresetKey.CustomerOrderCanceled, "SDK-словарь: заказ {caseName} отменён"],
    ]),
  ],
  ["en", new Map([[CaseActionPresetKey.CustomerOrderReminder, "SDK dictionary: see you {caseStartDate}"]])],
]);

/**
 * Функция-источник над словарём: строка — один текст во все каналы фразы, `undefined` — фраза каталога.
 * С i18next то же самое выглядит так:
 *
 * ```ts
 * const resolveFromI18n: CaseActionTextResolver = ({ key, language }) =>
 *   i18n.exists(`caseActions.${key}`, { lng: language }) ? i18n.t(`caseActions.${key}`, { lng: language }) : undefined;
 * ```
 *
 * Функция синхронная: словарь загружается приложением до сборки набора.
 */
const resolveFromDictionary: CaseActionTextResolver = ({ key, language }) => dictionary.get(language)?.get(key);

/** Замена вызова: перекрывает перевод словаря для отмены заказа клиенту (ru). */
const callOverrides: CaseActionTextOverrides = {
  ru: { [CaseActionPresetKey.CustomerOrderCanceled]: "SDK-вызов: заказ {caseName} отменён по вашей просьбе" },
};

/**
 * Настройки приложения: функция-источник — слой замен настроек. Объект вызова ложится слоем поверх неё
 * («каталог → настройки → вызов»).
 */
const presets = CaseActionPresets.configure({
  languages: ["ru", "en"],
  texts: defaultCaseActionPresetTexts,
  overrides: resolveFromDictionary,
});

/** Тот же набор без замен — эталон текстов «по умолчанию» для непереведённых ключей. */
const defaultActions = CaseActionPresets.base({ languages: ["ru", "en"], texts: defaultCaseActionPresetTexts });

// Поля услуги — литералы; SDK сам действия не подставляет, поэтому набор передаётся явно.
const serviceDraft: ServiceItemForCreateOrUpdate = {
  name: "SDK case actions: тексты из словаря (temp)",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
  needApproval: false,
  caseActionList: presets.base({ overrides: callOverrides }),
};

/** Тексты действия по каналам на одном языке. */
function textsByChannel(action: CaseAction, language: string): Map<DeliveryChannel | undefined, string> {
  return new Map(
    (action.notificationProperties?.deliveryChannelMessageList ?? []).map((message) => [
      message.deliveryChannelList?.[0],
      message.multiLanguageMessage?.languageMessageList?.find((variant) => variant.languageList?.[0] === language)
        ?.text ?? "",
    ]),
  );
}

/** Действие набора по ключу: находится по постоянному `rid` ключа. */
function presetAction(actions: CaseAction[], key: CaseActionPresetKey): CaseAction {
  const [action] = findCaseActions(actions, key);
  if (!action) {
    throw new Error(`Нет действия ${key}`);
  }

  return action;
}

/** Проверяет, что все каналы фразы ключа на языке начинаются с `prefix` (переменные — Liquid, поэтому начало). */
function assertAllChannels(saved: CaseAction[], key: CaseActionPresetKey, language: string, prefix: string): void {
  const texts = [...textsByChannel(presetAction(saved, key), language).values()];
  if (texts.length === 0 || texts.some((text) => !text.includes(prefix))) {
    throw new Error(`${language}.${key}: ожидался текст «${prefix}…» во всех каналах`);
  }
}

/** Проверяет, что фраза ключа на языке совпадает с набором по умолчанию во всех каналах. */
function assertDefault(saved: CaseAction[], key: CaseActionPresetKey, language: string): void {
  const actual = textsByChannel(presetAction(saved, key), language);
  const expected = textsByChannel(presetAction(defaultActions, key), language);
  if (actual.size !== expected.size || [...expected].some(([channel, text]) => actual.get(channel) !== text)) {
    throw new Error(`${language}.${key}: ожидались тексты каталога по умолчанию`);
  }
}

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/case-actions-text-resolver" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль — владельца временной услуги.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временной услуги");
  }
  console.log("Выбрать профиль: OK");

  // Создать временную услугу с базовым набором: тексты словаря и замены вызова уже подставлены в действия.
  const created = await client.services.create(serviceDraft, { profileId });
  if (!created.id) {
    throw new Error("Create не вернул ID услуги");
  }
  const itemId = created.id;
  console.log("Создать временную услугу:", JSON.stringify({ itemId }));

  let deleted = false;

  // Удалить временную услугу и при провале проверки: её действия иначе слали бы реальные уведомления.
  try {
    // Независимо прочитать услугу: проверяется то, что сохранил сервер, а не ответ create.
    const read = await client.services.get(itemId);
    const saved = read.caseActionList ?? [];
    if (saved.length !== 11) {
      throw new Error("Ожидалось 11 сохранённых действий, получено " + saved.length);
    }

    // Переведённые ключи — из словаря во всех каналах фразы.
    assertAllChannels(saved, CaseActionPresetKey.CustomerOrderReminder, "ru", "SDK-словарь: ждём вас");
    assertAllChannels(saved, CaseActionPresetKey.CustomerOrderReminder, "en", "SDK dictionary: see you");

    // Объект вызова перекрывает перевод словаря.
    assertAllChannels(saved, CaseActionPresetKey.CustomerOrderCanceled, "ru", "SDK-вызов: заказ");

    // Непереведённые ключи и языки — тексты каталога по умолчанию.
    assertDefault(saved, CaseActionPresetKey.CustomerOrderCanceled, "en");
    assertDefault(saved, CaseActionPresetKey.CustomerOrderCreated, "ru");
    assertDefault(saved, CaseActionPresetKey.ExecutorOrderCreated, "en");
    console.log("Проверить тексты из словаря и замены вызова: OK");
  } finally {
    // Ошибка удаления только логируется, чтобы не скрыть ошибку проверки.
    try {
      const deletedCount = await client.services.delete(itemId);
      deleted = deletedCount === 1;
      console.log("Удалить временную услугу:", JSON.stringify({ deletedCount }));
    } catch (cleanupError) {
      console.error(`Удалить временную услугу ${itemId}: FAILED`, cleanupError);
    }
  }
  if (!deleted) {
    throw new Error(`Временная услуга ${itemId} не удалена: удалите её вручную`);
  }
  console.log("case-actions-text-resolver: все шаги выполнены, временный элемент удалён — OK");
}

void main().catch((cause: unknown) => {
  console.error("case-actions-text-resolver: выполнение остановлено — FAILED");
  if (cause instanceof TorrowSdkError) {
    console.error(cause.toJSON());
    console.error(cause.publicMessage ?? "Не удалось выполнить операцию с услугой.");
    if (cause.effects?.some((effect) => effect.state === TorrowSdkEffectState.Unknown)) {
      console.error("Исход записи неизвестен: отдельно прочитайте временную услугу перед повтором или удалением.");
    }
  } else {
    console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
  }

  // Автоматического повтора/cleanup нет: сервер мог применить запись до потери подтверждения.
  process.exitCode = 1;
});
