import { TorrowSdkErrorDomain, OtpErrorReason } from "@torrow/sdk-client";
import { DEFAULT_APP_CREDENTIALS, type LoginCleanupData, type AppCredentials } from "@torrow/sdk-auth";
import { TorrowClient, TorrowSdkError } from "@torrow/sdk-client";

/** Приложение отзывает неожиданный refresh независимо от отмены основного шага. */
export async function cleanupOtpFlow(data: LoginCleanupData | undefined, credentials?: AppCredentials): Promise<void> {
  if (!data) {
    return;
  }
  const app = credentials ?? DEFAULT_APP_CREDENTIALS;
  const client = new TorrowClient({
    appCredentials: app,
  });
  try {
    await client.auth.revoke(data.refreshToken, { signal: AbortSignal.timeout(5000) });
  } catch {
    console.error("Refresh cleanup не подтверждён; повтор не выполняется автоматически.");
  }
}

/** Диагностика примера не печатает upstream body, токены, OTP или challenge. */
export function printOtpFlowFailure(error: unknown): void {
  if (
    error instanceof TorrowSdkError &&
    error.detail?.domain === TorrowSdkErrorDomain.Otp &&
    error.detail.reason === OtpErrorReason.InvalidChallenge
  ) {
    console.error("Продолжение OTP недействительно; начните новый вход.");

    return;
  }
  console.error(
    error instanceof TorrowSdkError ? `OTP: ${error.category}` : "Вход прерван; исход запроса может быть неизвестен.",
  );
}
