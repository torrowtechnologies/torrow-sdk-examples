/**
 * Хост мастеров для примеров `examples/node/auth/wizard/`: то, что в MCP делает сервер между вызовами агента.
 *
 * - состояние между шагами проходит через JSON (как запечатанный контекст, который хост хранит);
 * - код для шага берётся из IMAP-ящика примеров или stdin по детали шага;
 * - шаг `Waiting` пережидается по `retryAfterSeconds`;
 * - сроки шагов (повторная отправка кода, сессия Mobile ID) печатаются в лог — как хост показал бы их пользователю.
 */
import type { AuthWizardCodeDetail, AuthWizardWaitingDetail } from "@torrow/sdk-auth";
import { TorrowSdkErrorDomain } from "@torrow/sdk-client";
import { createLoginGetCode } from "./test-user.js";

/** Состояние «между вызовами»: сериализация и разбор, как у хоста, который хранит его снаружи. */
export function throughJson<T>(state: T): T {
  return JSON.parse(JSON.stringify(state)) as T;
}

/**
 * Код для шага кода (входа или удаления): адрес и длина — из детали шага. Письмо ищется среди пришедших после вызова,
 * поэтому ждать код удаления, который ещё не введён, нужно начинать до отправки неверного кода.
 */
export function codeForStep(detail: AuthWizardCodeDetail): Promise<string> {
  const account = { accountType: detail.accountType, accountName: detail.accountName };
  console.log(
    JSON.stringify({
      step: "codeSent",
      accountType: detail.accountType,

      // Когда можно попросить новый код (`{ resendCode: true }`); null — сервер срок не сообщил.
      nextSendAt: detail.nextSendAtMs !== undefined ? new Date(detail.nextSendAtMs).toISOString() : null,
      ...(detail.lastError ? { lastError: detail.lastError, serverErrorName: detail.error?.serverError?.name } : {}),
    }),
  );

  return createLoginGetCode(account)({
    challenge: {
      sessionId: "",
      ...account,
      ...(detail.codeLength !== undefined ? { codeLength: detail.codeLength } : {}),
      expiresAtMs: detail.expiresAtMs,
    },
  });
}

/** Переждать шаг `Waiting`: лимит отправки кода или ожидание Mobile ID. */
export async function waitOut(detail: AuthWizardWaitingDetail): Promise<void> {
  console.log(
    JSON.stringify({
      step: "waiting",
      reason: detail.reason,
      retryAfterSeconds: detail.retryAfterSeconds,

      // Mobile ID: до какого момента ждать подтверждения; лимит кода: подсказал ли срок сервер.
      ...(detail.expiresAtMs !== undefined ? { expiresAt: new Date(detail.expiresAtMs).toISOString() } : {}),
      ...(detail.error
        ? {
            serverHint:
              detail.error.detail?.domain === TorrowSdkErrorDomain.Otp &&
              detail.error.detail.retryAfterSeconds !== undefined,
          }
        : {}),
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, (detail.retryAfterSeconds + 1) * 1000));
}
