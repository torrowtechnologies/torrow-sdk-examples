import { TorrowSdkError, TorrowSdkErrorCategory } from "@torrow/sdk-client";

/** Подсказка только для распознанного отказа транспорта при auth-запросе. */
export const ERR_FETCH_FAILED_NETWORK_HINT =
  "Сеть/TLS: проверь VPN, прокси, DNS и доступ к шлюзу API (по умолчанию https://torrow.net). Другой хост — задай baseUrl в TorrowAuth.connect / TorrowClient.";

/** Отделяет отказ соединения от HTTP, auth и произвольных ошибок примера. */
export function networkHintForExampleAuthError(error: unknown): string | undefined {
  return error instanceof TorrowSdkError && error.category === TorrowSdkErrorCategory.TransportFailure
    ? ERR_FETCH_FAILED_NETWORK_HINT
    : undefined;
}
