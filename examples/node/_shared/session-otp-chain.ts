import { TorrowSdkError, TorrowSdkErrorDomain, OtpErrorReason } from "@torrow/sdk-client";
/**
 * Единый entry сессии для domain-примеров.
 *
 * 1. **`TorrowAuth.connect`** — файл токенов (`FileTokenStorage`): живой access / refresh.
 * 2. Если не `authenticated` — **`loginWithOtp`** (Basic: env override или дефолт SDK):
 *    IMAP (`getCode`), при неудаче или отсутствии IMAP — stdin.
 * 3. Access так и нет → подсказка и **`process.exit(1)`**.
 *
 * Auth-примеры этот хелпер не используют: там явный `TorrowAuth.connect` / `loginWithOtp`.
 *
 * Peer (participation): **`openPeerExampleAuthSession`** —
 * `TORROW_PEER_AUTH_ACCOUNT_*` + `TORROW_PEER_TOKEN_FILE` / `.torrow-peer-session.json`.
 */
import {
  TorrowAuth,
  TokenSessionStatus,
  type AuthAccount,
  type AuthResult,
  type GetCodeContext,
  type TokenSession,
} from "@torrow/sdk-auth";
import { FileTokenStorage } from "@torrow/sdk-auth/node";
import { readAppCredentialsFromEnv, readPeerTokenFilePathFromEnv, readTokenFilePathFromEnv } from "./session-env.js";
import { readDeviceInfoFromEnv } from "./device-info-from-env.js";
import {
  canTryImapEmailOtpForAccount,
  createImapObtainCodeForAccount,
  isImapMailboxAddress,
} from "./session-otp-email.js";
import { testUserRegistration } from "./test-user.js";
import { createStdinObtainCode } from "./session-otp-interactive.js";
import { networkHintForExampleAuthError } from "./session-network-hint.js";
import {
  logSendCodeSummary,
  printRequestTokenAuthHeaderMissing,
  printSendCodeRateLimitExceeded,
  readPeerTorrowAuthAccountFromEnv,
  readTorrowAuthAccountFromEnv,
} from "./session-otp-sendcode.js";

const SHARED_README = "examples/node/_shared/README.md";

/** OTP не дал access: нет кода / IMAP не дошёл / stdin без TTY. */
export const ERR_OTP_CHAIN_FAILED = [
  "Не удалось получить access после файла сессии / refresh.",
  "Проверь IMAP (TORROW_IMAP_* + Email = TORROW_IMAP_USER) и/или ввод кода с клавиатуры (TORROW_AUTH_ACCOUNT_NAME + TORROW_AUTH_ACCOUNT_TYPE).",
  "Peer: TORROW_PEER_AUTH_ACCOUNT_NAME + TORROW_PEER_AUTH_ACCOUNT_TYPE (+ stdin, если email ≠ IMAP_USER).",
  `Подробности: ${SHARED_README}`,
].join("\n");

/** Одна строка для логов: `Error.message` + `cause` (в т.ч. `ECONNREFUSED` / `UND_ERR_CONNECT_TIMEOUT`). */
export function formatExampleAuthError(err: unknown): string {
  if (!(err instanceof Error)) {
    return String(err);
  }
  const bits: string[] = [`${err.name}: ${err.message}`];
  const c = (err as Error & { cause?: unknown }).cause;
  if (c !== undefined && c !== null) {
    if (c instanceof Error) {
      const code = typeof (c as NodeJS.ErrnoException).code === "string" ? (c as NodeJS.ErrnoException).code : "";
      bits.push(code ? `cause: ${c.name}: ${c.message} (${code})` : `cause: ${c.name}: ${c.message}`);
    } else {
      bits.push(`cause: ${String(c)}`);
    }
  }

  return bits.join(" — ");
}

/** Нет access после connect/login — печатает причину и **`process.exit(1)`**. */
export function assertExampleSessionHasAccess(session: TokenSession): void {
  if (session.status === TokenSessionStatus.Authenticated || session.getTokenSnapshot().accessToken?.trim()) {
    return;
  }
  console.error(ERR_OTP_CHAIN_FAILED);
  process.exit(1);
}

export type OpenExampleAuthSessionOptions = {
  /** Стабильная строка продукта в логах шлюза; у каждого примера своя. */
  userAgent: string;
  /**
   * Путь к JSON файлу токенов. По умолчанию — **`TORROW_TOKEN_FILE`** / `examples/.torrow-session.json`.
   * Peer: **`TORROW_PEER_TOKEN_FILE`** / `examples/.torrow-peer-session.json`.
   */
  tokenFilePath?: string;
  /**
   * OTP-аккаунт. По умолчанию — **`TORROW_AUTH_ACCOUNT_*`**.
   * Peer: **`TORROW_PEER_AUTH_ACCOUNT_*`** через {@link openPeerExampleAuthSession}.
   */
  account?: AuthAccount;
  /**
   * Не подставлять owner `TORROW_AUTH_ACCOUNT_*`, если `account` не передан
   * (peer token-only: без peer OTP-ключей OTP не стартует на чужой аккаунт).
   */
  skipDefaultAccount?: boolean;
};

/** `getCode` для `loginWithOtp`: IMAP или stdin. */
type ObtainCodeFn = (ctx: GetCodeContext) => Promise<string>;

/**
 * Restore из **`FileTokenStorage`**; если не authenticated — OTP (IMAP → stdin).
 *
 * Domain-примеры зовут это и получают `{ client, session }`.
 * Telegram deep-link сюда не входит — только `functional/login-with-link.ts`.
 */
export async function openExampleAuthSession(options: OpenExampleAuthSessionOptions): Promise<AuthResult> {
  const appCredentials = readAppCredentialsFromEnv();
  const tokenStorage = new FileTokenStorage(options.tokenFilePath ?? readTokenFilePathFromEnv());
  const deviceInfo = await readDeviceInfoFromEnv(tokenStorage);

  let handle = await TorrowAuth.connect({
    userAgent: options.userAgent,
    appCredentials,
    tokenStorage,
    deviceInfo,
  });

  // Живой access (или connect сам освежил через refresh) — OTP не трогаем. `RegistrationRequired` — тоже вход
  // уже есть: повторный OTP дал бы тот же статус, регистрация — дело примера (`object/register-user.ts`).
  const status = handle.session.status;
  if (status === TokenSessionStatus.Authenticated || status === TokenSessionStatus.RegistrationRequired) {
    return handle;
  }

  const account = options.account ?? (options.skipDefaultAccount ? undefined : readTorrowAuthAccountFromEnv());
  if (!account) {
    console.error(
      [
        "Сессия не authenticated, а OTP-аккаунт не задан.",
        "Owner: TORROW_AUTH_ACCOUNT_NAME + TORROW_AUTH_ACCOUNT_TYPE.",
        "Peer: TORROW_PEER_AUTH_ACCOUNT_NAME + TORROW_PEER_AUTH_ACCOUNT_TYPE.",
        `Или положи живой access/refresh в файл токенов. ${SHARED_README}`,
      ].join("\n"),
    );
    process.exit(1);
  }

  const tryLogin = async (obtainCode: ObtainCodeFn) =>
    TorrowAuth.loginWithOtp({
      userAgent: options.userAgent,
      appCredentials,
      tokenStorage,
      deviceInfo,
      account,
      onCodeSent: logSendCodeSummary,
      getCode: obtainCode,
    });

  // IMAP только если env выглядит валидно и mailbox = account email. Иначе сразу stdin.
  let imapError: unknown;
  if (canTryImapEmailOtpForAccount(account)) {
    try {
      handle = await tryLogin(createImapObtainCodeForAccount(account));
      assertExampleSessionHasAccess(handle.session);

      return handle;
    } catch (e: unknown) {
      // Лимит кода / нет Basic — вторая попытка бессмысленна (ещё один sendCode).
      if (
        e instanceof TorrowSdkError &&
        e.detail?.domain === TorrowSdkErrorDomain.Otp &&
        e.detail.reason === OtpErrorReason.CodeRequestLimitExceeded
      ) {
        printSendCodeRateLimitExceeded(e);
        process.exit(1);
      }
      if (
        e instanceof TorrowSdkError &&
        e.detail?.domain === TorrowSdkErrorDomain.Otp &&
        e.detail.reason === OtpErrorReason.AuthHeaderMissing
      ) {
        printRequestTokenAuthHeaderMissing(e);
        process.exit(1);
      }
      imapError = e;
      console.error(
        "IMAP-OTP не удался; при интерактивном stdin будет вторая попытка (sendCode + ввод кода):",
        formatExampleAuthError(e),
      );
    }
  }

  try {
    handle = await tryLogin(createStdinObtainCode(account.accountType));
    assertExampleSessionHasAccess(handle.session);

    return handle;
  } catch (e: unknown) {
    if (
      e instanceof TorrowSdkError &&
      e.detail?.domain === TorrowSdkErrorDomain.Otp &&
      e.detail.reason === OtpErrorReason.CodeRequestLimitExceeded
    ) {
      printSendCodeRateLimitExceeded(e);
      process.exit(1);
    }
    if (
      e instanceof TorrowSdkError &&
      e.detail?.domain === TorrowSdkErrorDomain.Otp &&
      e.detail.reason === OtpErrorReason.AuthHeaderMissing
    ) {
      printRequestTokenAuthHeaderMissing(e);
      process.exit(1);
    }
    console.error(ERR_OTP_CHAIN_FAILED);
    if (imapError !== undefined) {
      console.error("Ошибка IMAP-OTP:", formatExampleAuthError(imapError));
    }
    console.error("Ошибка stdin-OTP:", formatExampleAuthError(e));
    const networkHint = networkHintForExampleAuthError(e);
    if (networkHint) {
      console.error(networkHint);
    }
    process.exit(1);
  }
}

export type OpenPeerExampleAuthSessionOptions = {
  userAgent: string;
};

/**
 * Вторая сессия для participation-примеров.
 *
 * Включается если заданы **`TORROW_PEER_AUTH_ACCOUNT_NAME`** + **`TORROW_PEER_AUTH_ACCOUNT_TYPE`**
 * и/или явный **`TORROW_PEER_TOKEN_FILE`**.
 * Токены: **`TORROW_PEER_TOKEN_FILE`** или **`examples/.torrow-peer-session.json`**.
 * OTP при необходимости — peer-аккаунт (stdin, если email ≠ `TORROW_IMAP_USER`).
 *
 * 
ull` — peer не настроен (примеры уходят в owner-only / skip).
 */
export async function openPeerExampleAuthSession(
  options: OpenPeerExampleAuthSessionOptions,
): Promise<AuthResult | null> {
  const peerAccount = readPeerTorrowAuthAccountFromEnv();
  const peerTokenExplicit = Boolean(process.env.TORROW_PEER_TOKEN_FILE?.trim());
  if (!peerAccount && !peerTokenExplicit) {
    return null;
  }

  const tokenFilePath = readPeerTokenFilePathFromEnv();
  console.log(
    JSON.stringify({
      peerSession: "open",
      tokenFilePath,
      otpAccount: peerAccount ? { accountType: peerAccount.accountType, accountName: peerAccount.accountName } : null,
      hint: peerAccount
        ? "если access нет — OTP на peer (stdin, если mailbox ≠ TORROW_IMAP_USER)"
        : "только файл токенов; для OTP задай TORROW_PEER_AUTH_ACCOUNT_*",
    }),
  );

  const handle = await openExampleAuthSession({
    userAgent: options.userAgent,
    tokenFilePath,
    account: peerAccount,
    skipDefaultAccount: true,
  });

  // Peer — подадрес IMAP-ящика примеров (`local+tag@domain`): при первом входе пользователя ещё нет, сервер
  // отвечает `RegistrationRequired`. Такой адрес принадлежит владельцу ящика, поэтому пример регистрирует его сам —
  // второй пользователь появляется без отдельного ящика и ручного ввода кода (examples/README.md, «Тестирование через
  // подадреса»). Чужой адрес не регистрируется.
  if (
    handle.session.status === TokenSessionStatus.RegistrationRequired &&
    peerAccount &&
    isImapSubaddress(peerAccount.accountName)
  ) {
    await handle.session.registerUser(testUserRegistration(peerAccount, undefined, "Пример Peer SDK"));
    console.log(JSON.stringify({ peerSession: "registered", accountName: peerAccount.accountName }));
  }

  return handle;
}

/** Адрес — подадрес (`local+tag@domain`) ящика `TORROW_IMAP_USER`, а не сам ящик. */
function isImapSubaddress(accountName: string): boolean {
  const imapUser = process.env.TORROW_IMAP_USER?.trim();

  return Boolean(imapUser) && accountName.includes("+") && isImapMailboxAddress(accountName, imapUser!);
}
