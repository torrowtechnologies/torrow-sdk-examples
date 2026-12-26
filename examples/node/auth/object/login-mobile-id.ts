import { AccountType, AuthScope, VerificationMethod, TorrowSdkError } from "@torrow/sdk-client";
/**
 * Пошаговый Mobile ID: приложение управляет ожиданием и SMS fallback без storage.
 * Env: TORROW_AUTH_ACCOUNT_NAME, TORROW_AUTH_ACCOUNT_TYPE=Phone; app/device — auth helpers.
 * **Мутация.** Отправляет реальный challenge и выполняет вход.
 */
import { setTimeout } from "node:timers/promises";
import { LoginFlowStatus, TorrowAuth, type LoginFlowOptions } from "@torrow/sdk-auth";
import { readAppCredentialsFromEnv } from "../../_shared/session-env.js";
import { readDeviceInfoFromEnv } from "../../_shared/device-info-from-env.js";
import { readTorrowAuthAccountFromEnv } from "../../_shared/session-otp-sendcode.js";
import { createStdinObtainCode } from "../../_shared/session-otp-interactive.js";
import { cleanupOtpFlow, printOtpFlowFailure } from "../../_shared/otp-flow-cleanup.js";

/** Демонстрирует управляемое приложением ожидание Mobile ID и SMS fallback. */
async function main(): Promise<void> {
  // Mobile ID работает с номером телефона. Опциональные app credentials и
  // устройство читаем один раз, чтобы параметры не менялись между шагами flow.
  const appCredentials = readAppCredentialsFromEnv();
  const account = readTorrowAuthAccountFromEnv();
  if (account.accountType !== AccountType.Phone) {
    throw new Error("Mobile ID example requires Phone");
  }
  const options: LoginFlowOptions = {
    appCredentials,
    deviceInfo: await readDeviceInfoFromEnv(),
    scopes: [AuthScope.UserApi], // Доступ к пользовательскому API без запроса offline_access.
    splitTokens: false, // Для Node нужны полные токены в JSON, без разделения на cookies.
  };
  try {
    // preferredMethod — пожелание серверу, supportedMethods — возможности клиента.
    // При фактическом MtsMobileId начальный статус Pending, при Sms — AwaitingCode.
    let challenge = await TorrowAuth.createLoginFlow(options).start({
      account,
      preferredMethod: VerificationMethod.MtsMobileId,
      supportedMethods: [VerificationMethod.MtsMobileId, VerificationMethod.Sms],
    });

    // Цикл принадлежит приложению: SDK возвращает результат одного запроса.
    // Завершение — Completed, ошибка (в т. ч. LoginRejected) или истечение challenge при complete.
    for (;;) {
      // Диагностика содержит только статус и метод, без challenge целиком и секретов.
      console.log({ status: challenge.status, usedMethod: challenge.usedMethod });

      // При Pending ввод не нужен. Переход Mobile ID в SMS — та же auth-сессия
      // со статусом AwaitingCode и методом Sms: запрашиваем SMS-код для следующей попытки.
      const code =
        challenge.status === LoginFlowStatus.AwaitingCode
          ? await createStdinObtainCode(AccountType.Phone)({ challenge })
          : undefined;

      // Каждый шаг может выполняться новым экземпляром с прежними опциями.
      // Код локален для текущей итерации: после возврата к Pending он не отправится повторно.
      const result = await TorrowAuth.createLoginFlow(options).complete({
        challenge,
        code,
      });

      // Пример не сохраняет токены, поэтому явно отзывает полученный refresh.
      // Для рабочего сценария использовать access нужно до cleanup. На промежуточных
      // шагах возможный refresh доступен отдельно через result.cleanup.
      await cleanupOtpFlow(
        result.status === LoginFlowStatus.Completed
          ? result.tokens.refreshToken
            ? { refreshToken: result.tokens.refreshToken }
            : undefined
          : result.cleanup,
        appCredentials,
      );

      // Завершённый шаг не содержит challenge для дальнейшего ожидания.
      if (result.status === LoginFlowStatus.Completed) {
        console.log({ status: result.status });

        return;
      }

      // Продолжаем с новым challenge, сохранившим sessionId и исходный deadline.
      challenge = result.challenge;

      // Ждём только при Pending. Интервал ограничиваем остатком срока, а просроченный
      // challenge следующий complete отклонит до HTTP. При AwaitingCode переходим к вводу.
      if (challenge.status === LoginFlowStatus.Pending) {
        await setTimeout(
          Math.min((challenge.pollIntervalSeconds ?? 3) * 1000, Math.max(0, challenge.expiresAtMs - Date.now())),
        );
      }
    }
  } catch (error) {
    // Cleanup повреждённого ответа выполняется с независимым timeout.
    // Ошибки выводятся без upstream body, OTP и токенов.
    if (error instanceof TorrowSdkError) {
      await cleanupOtpFlow(error.getSensitiveDetails().cleanup, appCredentials);
    }
    printOtpFlowFailure(error);
    process.exitCode = 1;
  }
}

// Перехватываем также ошибки подготовки env/устройства до основного try.
main().catch((error: unknown) => {
  printOtpFlowFailure(error);
  process.exitCode = 1;
});
