/**
 * Временная услуга: тексты напоминания из фраз, переменных и флагов шаблона, подключение Max и разбор текстов.
 * Liquid вручную не пишется: header, флаги footer, экранирование и пояс дат собирает генератор SDK.
 * Создаёт и удаляет свой элемент; сессия — через общий auth helper (env только для auth).
 * Сообщения показывают пройденные шаги и итог; при отказе автоматических retry/cleanup нет.
 */
import {
  CaseActionMessage,
  CaseActionRecipients,
  CaseActions,
  CaseActionTemplate,
  CaseActionTemplateFlag,
  CaseActionText,
  CaseActionTextKind,
  CaseActionTrigger,
  CaseMessageVar,
  CaseMessageVariable,
  caseMessage,
  connectCaseActionsMax,
  DeliveryChannel,
  SECONDS_PER_HOUR,
  TorrowSdkEffectState,
  TorrowSdkError,
  type CaseAction,
  type CaseActionTemplateOptions,
  type ServiceItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { ServiceBuilder } from "@torrow/sdk-client/builders";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";
import { EXAMPLE_CLIENT_FIELD_REQUIREMENTS } from "../_shared/service-client-fields.js";

/** Флаги footer и пояс на всё напоминание; подпись пояса — по языкам. */
const template: CaseActionTemplateOptions = {
  hideResourceDescription: true,
  hideAddress: true,
  timeZone: { id: "Asia/Yekaterinburg", label: { ru: "Екб", en: "YEKT" } },
};

/** Начало заказа: дата выводится в поясе из `template.timeZone`. */
const startDate = CaseMessageVar.of(CaseMessageVariable.CaseStartDate);

/** Напоминание клиенту в Push и Telegram: ru — tagged template, en — фраза-строка с плейсхолдерами. */
const reminder: CaseAction = CaseActions.reminder({
  trigger: CaseActionTrigger.relativeToStart(-2 * SECONDS_PER_HOUR),
  to: CaseActionRecipients.customer(),
  messages: CaseActionMessage.channels(
    [DeliveryChannel.Push, DeliveryChannel.Telegram],
    {
      ru: caseMessage`Напоминаем: визит ${startDate}. Услуга «${CaseMessageVar.of(CaseMessageVariable.ServiceName)}» & <SDK>.`,
      en: CaseActionText.fromPhrase("Reminder: your visit at {caseStartDate}. Service: {serviceName|truncate:30}."),
    },
    { template: CaseActionTemplate.standard(template) },
  ),
});

// Поля услуги — литералы; env используется только общим auth helper. Max подключается копией Telegram.
const serviceDraft: ServiceItemForCreateOrUpdate = ServiceBuilder.create({
  name: "SDK case actions: тексты напоминания (temp)",

  // Имя и контакт клиента, как требует редактор приложения (SDK требует контакт только при CRM).
  participateFieldRequirements: EXAMPLE_CLIENT_FIELD_REQUIREMENTS,
  needApproval: false,
})
  .withCaseActions(connectCaseActionsMax([reminder]))
  .build().body;

/** Текст сохранённого сообщения канала на языке по умолчанию. */
function defaultText(action: CaseAction | undefined, channel: DeliveryChannel): string {
  const message = action?.notificationProperties?.deliveryChannelMessageList?.find((candidate) =>
    candidate.deliveryChannelList?.includes(channel),
  );
  const text = message?.multiLanguageMessage?.languageMessageList?.find((variant) => variant.default)?.text;
  if (!text) {
    throw new Error(`Нет сохранённого текста канала ${channel}`);
  }

  return text;
}

async function main(): Promise<void> {
  // Открыть сессию.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/case-actions-message-texts" });
  console.log("Открыть сессию: OK");

  // Выбрать профиль.
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временной услуги");
  }
  console.log("Выбрать профиль: OK");

  // Создать временную услугу с напоминанием в Push, Telegram и Max.
  const created = await client.services.create(serviceDraft, { profileId });
  if (!created.id) {
    throw new Error("Create не вернул ID услуги");
  }
  const itemId = created.id;
  console.log("Создать временную услугу:", JSON.stringify({ itemId }));

  // Независимо прочитать услугу и разобрать сохранённые тексты обратно.
  const read = await client.services.get(itemId);
  const saved = read.caseActionList?.[0];
  const push = CaseActionText.parse(defaultText(saved, DeliveryChannel.Push));
  const max = CaseActionText.parse(defaultText(saved, DeliveryChannel.Max));
  if (push.kind !== CaseActionTextKind.Standard || max.kind !== CaseActionTextKind.Standard) {
    throw new Error("Сохранённые тексты должны разбираться как стандартная обёртка");
  }

  // Push читает только пояс: HIDE_* в Push не пишутся.
  const pushFlags = push.flags.map((flag) => flag.flag);
  if (pushFlags.join() !== [CaseActionTemplateFlag.TimeZone, CaseActionTemplateFlag.TimeZoneName].join()) {
    throw new Error("Флаги Push: ожидались только TIME_ZONE и TIME_ZONE_NAME, получено " + pushFlags.join());
  }

  // Max — копия Telegram с max_header/max_footer; флаги footer и тело сохранены.
  if (
    max.channel !== DeliveryChannel.Max ||
    !max.flags.some((flag) => flag.flag === CaseActionTemplateFlag.HideAddress)
  ) {
    throw new Error("Сообщение Max должно быть копией Telegram с флагами footer");
  }
  if (max.message === null || max.message.parts.length !== 5) {
    throw new Error("Тело Max должно разобраться в текст с двумя переменными");
  }
  console.log("Проверить сохранённые тексты:", JSON.stringify({ pushFlags, maxBody: max.body }));

  // Удалить временную услугу.
  const cleanupVersion = read.meta?.version;
  if (!cleanupVersion) {
    throw new Error("Нет подтверждённой версии для удаления временной услуги");
  }
  const deletedCount = await client.services.delete(itemId, {
    versionToCheck: cleanupVersion,
  });
  if (deletedCount !== 1) {
    throw new Error("Ожидалось удаление одного временного элемента, удалено: " + deletedCount);
  }
  console.log("Удалить временную услугу:", JSON.stringify({ deletedCount }));
  console.log("case-actions-message-texts: все шаги выполнены, временный элемент удалён — OK");
}

void main().catch((cause: unknown) => {
  console.error("case-actions-message-texts: выполнение остановлено — FAILED");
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
