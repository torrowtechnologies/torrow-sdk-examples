/**
 * Временная заметка: каналы доставки и свой cron → предупреждения о доставке → updateReminders → read → describe → cleanup.
 * Напоминание без канала допустимо (канал может появиться позже): SDK сообщает о нём предупреждением, запись не блокирует.
 */
import { strict as assert } from "node:assert";
import {
  DeliveryChannel,
  DeliveryStrategy,
  NoteType,
  PersonalReminderDeliveryWarningReason,
  personalReminderDeliveryWarnings,
  PersonalReminders,
  RecurrenceFrequency,
  type NoteItemForCreateOrUpdate,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const draft: NoteItemForCreateOrUpdate = {
  noteType: NoteType.Html,
  name: "SDK reminder channels (temp)",
  data: "<p>Temporary reminder channels example.</p>",
};

/** Свой cron (UTC): 1-го и 15-го числа в 09:00 — такого правила нет среди частот модели повтора. */
const CUSTOM_CRON = "0 9 1,15 * *";

// Оба канала по порядку попыток, отправка всеми каналами; повтор — свой cron как есть.
const twiceMonthly = PersonalReminders.create({
  date: new Date("2030-03-01T09:00:00.000Z"),
  name: "SDK twice a month",
  repeat: { frequency: RecurrenceFrequency.Custom, cron: CUSTOM_CRON },
  channels: [DeliveryChannel.Email, DeliveryChannel.Push],
  deliveryStrategy: DeliveryStrategy.All,
});

// Без каналов: сервер сохранит напоминание, но не отправит его, пока список не перезапишут с каналом.
const silent = PersonalReminders.create({
  date: new Date("2030-03-02T09:00:00.000Z"),
  name: "SDK no channel",
  channels: [],
});

async function main(): Promise<void> {
  // Сессия и профиль — единственный внешний контекст; заметку сценарий создаёт сам.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/notes-reminders-channels" });
  const profileId = (await client.user.profiles.list())[0]?.id;
  if (!profileId) {
    throw new Error("Нужен доступный профиль для временной заметки");
  }
  const reminders = [twiceMonthly, silent];

  // Предупреждения без HTTP: напоминание без канала распознаётся по самому списку.
  const offline = personalReminderDeliveryWarnings(reminders);
  assert.deepEqual(
    offline.map((warning) => [warning.path, warning.code]),
    [["reminders[1]", PersonalReminderDeliveryWarningReason.NoDeliveryChannel]],
    "без канала — предупреждение NoDeliveryChannel",
  );

  // Настройку Email можно сверить только по способам доставки пользователя — отдельный явный запрос.
  // Push в этом списке есть всегда, поэтому SDK сверяет только Email.
  const availableChannels = (await client.user.notifications.listDeliveryWays()).flatMap((way) =>
    way.deliveryChannel ? [way.deliveryChannel] : [],
  );
  const emailConfigured = availableChannels.includes(DeliveryChannel.Email);
  const online = personalReminderDeliveryWarnings(reminders, { availableChannels });
  assert.equal(
    online.some(
      (warning) =>
        warning.path === "reminders[0]" && warning.code === PersonalReminderDeliveryWarningReason.ChannelNotConfigured,
    ),
    !emailConfigured,
    "ChannelNotConfigured — только если Email у пользователя не настроен",
  );
  console.log(`warnings: ${online.map((warning) => `${warning.path} ${warning.code}`).join("; ")} — OK`);

  let noteId: string | undefined;
  let primaryError: unknown;
  try {
    const created = await client.notes.create(draft, { profileId });
    noteId = created.id ?? undefined;
    if (!noteId) {
      throw new Error("create не вернул id заметки");
    }

    // Предупреждения запись не блокируют: список уходит целиком, включая напоминание без канала.
    await client.notes.updateReminders(noteId, reminders);

    // Чтение и разбор: свой cron возвращается как Custom без изменений, каналы — в порядке попыток.
    const saved = (await client.notes.get(noteId)).personalInfo?.personalReminders ?? [];
    const savedTwice = saved.find((reminder) => reminder.rid === twiceMonthly.rid);
    const savedSilent = saved.find((reminder) => reminder.rid === silent.rid);
    assert.ok(savedTwice && savedSilent, "оба напоминания сохранены");
    const description = PersonalReminders.describe(savedTwice);
    assert.ok(description.repeat?.frequency === RecurrenceFrequency.Custom, "свой cron распознан как Custom");
    assert.equal(description.repeat.cron, CUSTOM_CRON, "cron сохранён без изменений");
    assert.deepEqual(description.channels, [DeliveryChannel.Email, DeliveryChannel.Push], "каналы и их порядок");
    assert.equal(description.deliveryStrategy, DeliveryStrategy.All, "стратегия доставки сохранена");
    assert.deepEqual(PersonalReminders.describe(savedSilent).channels, [], "напоминание без канала сохранено");

    // Прочитанный список даёт те же предупреждения, что и собранный: их можно показывать после чтения.
    assert.deepEqual(
      personalReminderDeliveryWarnings(saved, { availableChannels })
        .map((warning) => warning.code)
        .sort(),
      online.map((warning) => warning.code).sort(),
      "предупреждения прочитанного списка совпадают",
    );
    console.log(`channels: Email+Push (All), cron=${CUSTOM_CRON}, пустые каналы — OK`);
  } catch (error: unknown) {
    primaryError = error;
  }

  if (primaryError !== undefined) {
    // После неизвестного исхода записи ничего не повторяем и не удаляем вслепую: id остаётся для ручной проверки.
    if (noteId) {
      console.error(`Сценарий остановлен; проверьте состояние noteId=${noteId}. Автоматического cleanup нет.`);
    }
    throw primaryError;
  }

  // Очистка — только созданной этим сценарием заметки и только после успешной проверки.
  if (!noteId) {
    throw new Error("Внутренняя ошибка сценария: после успешной проверки отсутствует noteId");
  }
  const deleted = await client.notes.delete(noteId, {
    isNeedAnnouncement: false,
  });
  assert.equal(deleted, 1, "delete: ожидается удаление одной заметки");
  console.log("cleanup: временная заметка удалена — OK");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
