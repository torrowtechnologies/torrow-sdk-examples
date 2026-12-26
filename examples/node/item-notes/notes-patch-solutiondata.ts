/**
 * Временная заметка: create → patchSolutionData → проверочный GET → delete.
 * `patchSolutionData` читает Full-снимок и защищает запись root-версией; пример отдельно
 * проверяет серверное состояние и удаляет только созданный им элемент.
 */
import {
  BlockObjectType,
  LayoutType,
  NoteType,
  TorrowSdkEffectState,
  TorrowSdkError,
  type NoteItemForCreateOrUpdate,
  type SolutionDataPatch,
} from "@torrow/sdk-client";
import { openExampleAuthSession } from "../_shared/session-otp-chain.js";

const draft: NoteItemForCreateOrUpdate = {
  name: "SDK patchSolutionData: временная заметка",
  noteType: NoteType.Html,
  data: "<p>Проверка настройки карточки.</p>",
};
const patchFields: SolutionDataPatch = {
  layoutType: LayoutType.NonImage,
  viewBlockSettings: {
    blockSettings: [
      {
        // Текущий backend mapper требует явное имя при сохранении блока.
        name: "Заметки",
        order: 0,
        objectType: BlockObjectType.Note,
        filter: {
          tags: ["sdk-patch-example"],
        },
      },
    ],
  },
};

async function main(): Promise<void> {
  // Сессия нужна для Full-чтения и записи; профиль определяет владельца временной заметки.
  const { client } = await openExampleAuthSession({ userAgent: "torrow-sdk-example/notes-patch-solutiondata" });
  console.log("Открыть сессию: OK");
  const profiles = await client.user.profiles.list();
  const profileId = profiles[0]?.id;
  if (!profileId) {
    throw new Error("Нужен хотя бы один Профиль пользователя.");
  }

  // Создаём собственный элемент, чтобы проверка и последующая очистка не затронули данные пользователя.
  const created = await client.notes.create(draft, {
    profileId,
  });
  const itemId = created.id;
  if (!itemId) {
    throw new Error("create не вернул ID заметки.");
  }
  console.log("Создать временную заметку:", JSON.stringify({ itemId }));

  let safeToDelete = true;
  let completed = false;
  let primaryFailure = false;
  let primaryError: unknown;
  let cleanupFailure = false;
  let cleanupError: unknown;
  try {
    // Выбранный вложенный объект заменяется целиком; SDK переносит корректные соседние настройки.
    const result = await client.notes.patchSolutionData(itemId, patchFields);
    console.log("Изменить layout:", JSON.stringify(result));
    if (result.effect !== TorrowSdkEffectState.Applied && result.effect !== TorrowSdkEffectState.NotApplied) {
      throw new Error("Нет подтверждённого исхода изменения.");
    }

    // ACK подтверждает вызов PUT; отдельное чтение проверяет именно сохранённые настройки.
    const after = await client.notes.get(itemId);
    const block = after.solutionData?.viewBlockSettings?.blockSettings?.find(
      (entry) => entry.objectType === BlockObjectType.Note,
    );
    if (
      after.solutionData?.layoutType !== LayoutType.NonImage || // `get` возвращает то же имя, что принял patch.
      block?.name !== "Заметки" ||
      block.order !== 0 ||
      !block?.filter?.tags?.includes("sdk-patch-example")
    ) {
      throw new Error("Проверочное чтение не подтвердило выбранные настройки.");
    }
    console.log(
      "Проверить настройки через get:",
      JSON.stringify({
        layoutType: after.solutionData.layoutType,
        block,
      }),
    );
    completed = true;
  } catch (cause) {
    primaryFailure = true;
    primaryError = cause;
    console.error("notes-patch-solutiondata: выполнение остановлено — FAILED");
    if (cause instanceof TorrowSdkError) {
      console.error(cause.toJSON());

      // Неопределённый эффект PUT нельзя разрешить удалением без отдельного чтения состояния.
      if (cause.effects?.some((entry) => entry.state === TorrowSdkEffectState.Unknown)) {
        safeToDelete = false;
        console.error("Исход записи неизвестен: отдельно проверьте элемент перед повтором или удалением.");
      }
    } else {
      console.error(cause instanceof Error ? cause.message : "Неизвестная ошибка.");
    }
  } finally {
    if (safeToDelete) {
      // Удаляем только подтверждённо созданную заметку; сбой cleanup не заменяет первичную ошибку.
      try {
        const deletedCount = await client.notes.delete(itemId);
        if (deletedCount !== 1) {
          cleanupFailure = true;
          cleanupError = new Error(`Не удалось удалить временную заметку: удалено ${deletedCount}.`);
        } else {
          console.log("Удалить временную заметку:", JSON.stringify({ deletedCount }));
        }
      } catch (cleanupCause) {
        cleanupFailure = true;
        cleanupError = cleanupCause;
      }
      if (cleanupFailure) {
        completed = false;
        console.error(
          "Очистка временной заметки не завершена:",
          cleanupError instanceof TorrowSdkError
            ? cleanupError.toJSON()
            : cleanupError instanceof Error
              ? cleanupError.message
              : "Неизвестная ошибка.",
        );
      }
    }
  }
  if (primaryFailure) {
    throw primaryError;
  }
  if (cleanupFailure) {
    throw cleanupError;
  }
  if (completed) {
    console.log("notes-patch-solutiondata: create → patch → get → delete — OK");
  }
}

void main().catch(() => {
  process.exitCode = 1;
});
