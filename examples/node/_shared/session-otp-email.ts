/**
 * Стратегия **`getCode`** для email-OTP: код из IMAP после `sendCode`.
 *
 * Сам логин здесь не делается — только колбэк «достань цифры из почты».
 * Полный вход: **`TorrowAuth.loginWithOtp`** / **`openExampleAuthSession`**.
 *
 * Нужны `TORROW_IMAP_HOST` + `TORROW_IMAP_USER` + `TORROW_IMAP_PASSWORD`,
 * `TORROW_AUTH_ACCOUNT_TYPE=Email` и тот же адрес в `TORROW_AUTH_ACCOUNT_NAME`.
 *
 * Прочитанное письмо с кодом удаляется из ящика, чтобы прогоны не копили мусор. Удаляются только письма, прошедшие
 * все фильтры этого чтения (отправитель, получатель, тема, время, код в теле); остальная почта не трогается.
 */
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import type { GetCodeContext } from "@torrow/sdk-auth";
import { AccountType } from "@torrow/sdk-client";
import { readTorrowAuthAccountFromEnv } from "./session-otp-sendcode.js";
import { requireEnv } from "./session-env.js";

/** IMAPS. Переопределение: `TORROW_IMAP_PORT`. */
const DEFAULT_IMAP_PORT = 993;
/** Пауза между опросами INBOX. `TORROW_MAIL_POLL_INTERVAL_MS`. */
const DEFAULT_POLL_MS = 5000;
/** Сколько ждать письмо. `TORROW_MAIL_WAIT_TIMEOUT_MS`. */
const DEFAULT_WAIT_MS = 180_000;
/** Отправитель писем с кодом. `TORROW_MAIL_SENDER`. */
const DEFAULT_MAIL_SENDER = "noreply@torrowtech.com";
/** Подстрока темы. `TORROW_MAIL_SUBJECT_INCLUDES`. */
const DEFAULT_MAIL_SUBJECT_TOKEN = "Torrow";

/** Положительное целое из env; мусор / пусто → fallback. */
function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const t = raw?.trim();
  if (!t) {
    return fallback;
  }
  const n = Number.parseInt(t, 10);

  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** `true`/`1`/`yes` и `false`/`0`/`no`; иначе default. */
function parseBool(raw: string | undefined, defaultValue: boolean): boolean {
  const t = raw?.trim().toLowerCase();
  if (t === "true" || t === "1" || t === "yes") {
    return true;
  }
  if (t === "false" || t === "0" || t === "no") {
    return false;
  }

  return defaultValue;
}

/** Адреса из IMAP-envelope (From / To / Cc), lower-case — сравниваем с отправителем и получателем. */
function envelopeFromAddresses(from: { address?: string }[] | undefined): string[] {
  if (!from?.length) {
    return [];
  }

  return from.map((x) => (x.address ?? "").trim().toLowerCase()).filter(Boolean);
}

function normalizeSubject(subject: string | undefined): string {
  return (subject ?? "").trim();
}

/**
 * Достаёт OTP из текста письма.
 * Длина — `SendCodeResp.codeLength` (для email обычно 6).
 * Несколько групп цифр: берём ту, рядом с которой есть «torrow»; иначе последнюю.
 */
function extractOtpCodeFromMailBody(text: string, codeLength: number): string | null {
  const digits = Number.isFinite(codeLength) && codeLength > 0 ? Math.trunc(codeLength) : 6;
  const normalized = text.replace(/\r\n/g, "\n");
  const matches = [...normalized.matchAll(new RegExp(`\\b(\\d{${digits}})\\b`, "g"))];
  if (matches.length === 0) {
    return null;
  }
  if (matches.length === 1) {
    return matches[0][1] ?? null;
  }
  for (const m of matches) {
    const idx = m.index ?? 0;
    const ctx = normalized.slice(Math.max(0, idx - 120), Math.min(normalized.length, idx + 130));
    if (/torrow/i.test(ctx)) {
      return m[1] ?? null;
    }
  }

  return matches[matches.length - 1][1] ?? null;
}

/** Параметры одного ожидания письма: env-конфиг + отсечка времени + длина кода. */
type ImapWaitOpts = {
  host: string;
  port: number;
  secure: boolean;
  tlsRejectUnauthorized: boolean;
  user: string;
  password: string;
  /** Письма с `internalDate` ≤ этого момента игнор. Ставится в начале `getCode` (после sendCode). */
  mailAfter: Date;
  /** Из `SendCodeResp.codeLength`, иначе 6. */
  codeLength: number;
  pollIntervalMs: number;
  waitTimeoutMs: number;
  expectedSender: string;
  subjectIncludes: string;
  /**
   * Адрес получателя (lower-case): письмо берётся, только если он есть в `To` / `Cc`. Нужен, когда в одном сценарии
   * коды идут на несколько подадресов одного ящика; без него — любое подходящее письмо.
   */
  recipient?: string;
};

/** Статичный IMAP-конфиг из env; `mailAfter` / `codeLength` появляются только в `getCode`. */
type ImapEnvConfig = Omit<ImapWaitOpts, "mailAfter" | "codeLength" | "recipient">;

/** Текст письма: plain, иначе HTML без тегов (код часто только в HTML-части). */
function mailBodyPlainText(parsed: { text?: string; html?: string | false }): string {
  const t = parsed.text?.trim();
  if (t) {
    return t;
  }
  if (typeof parsed.html === "string" && parsed.html) {
    return parsed.html
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  return "";
}

/** Письмо, прошедшее фильтры; из пачки берём самое свежее. */
type ImapOtpCandidate = {
  internalDate: Date;
  code: string;
  subj: string;
  fromList: string[];
  seq: number | undefined;
  /** UID письма в INBOX — по нему письмо удаляется после чтения кода. */
  uid: number;
};

/**
 * Удаляет из INBOX письма с кодом, прочитанные этим ожиданием (флаг `\Deleted` + `EXPUNGE`). Сбой удаления не
 * мешает входу: код уже получен, письмо останется в ящике, предупреждение — в лог.
 */
async function deleteCodeMessages(client: ImapFlow, uids: readonly number[]): Promise<void> {
  try {
    await client.messageDelete(uids.join(","), { uid: true });
    console.log(JSON.stringify({ imap: "deleted_messages", count: uids.length }));
  } catch (e: unknown) {
    console.error(JSON.stringify({ imap: "delete_failed", count: uids.length, error: String(e) }));
  }
}

/**
 * Один проход по хвосту INBOX (последние ~50 писем).
 * Фильтры: новее `mailAfter`, отправитель, получатель (если задан), подстрока темы, N цифр в теле.
 * Несколько писем → самое свежее (при равном времени — больший seq). Все подошедшие письма после чтения удаляются:
 * более старые — это повторно отправленные коды того же ожидания.
 */
async function tryReadCodeFromRecentInbox(client: ImapFlow, opts: ImapWaitOpts): Promise<string | null> {
  await client.mailboxOpen("INBOX");
  const mbox = client.mailbox;
  if (!mbox) {
    return null;
  }
  const exists = mbox.exists;
  if (!exists) {
    return null;
  }
  const windowSize = 50;
  const fromSeq = Math.max(1, exists - windowSize + 1);
  const range = `${fromSeq}:*`;
  const candidates: ImapOtpCandidate[] = [];
  for await (const msg of client.fetch(range, { uid: true, envelope: true, internalDate: true, source: true })) {
    const rawInternal = msg.internalDate;
    const internalDate = rawInternal instanceof Date ? rawInternal : rawInternal ? new Date(rawInternal) : null;
    if (!internalDate || Number.isNaN(internalDate.getTime())) {
      continue;
    }
    if (internalDate.getTime() <= opts.mailAfter.getTime()) {
      continue;
    }
    const fromList = envelopeFromAddresses(msg.envelope?.from);
    const senderLc = opts.expectedSender.trim().toLowerCase();
    if (!fromList.some((a) => a === senderLc)) {
      continue;
    }
    if (opts.recipient) {
      const recipients = envelopeFromAddresses([...(msg.envelope?.to ?? []), ...(msg.envelope?.cc ?? [])]);
      if (!recipients.includes(opts.recipient)) {
        continue;
      }
    }
    const subj = normalizeSubject(msg.envelope?.subject);
    if (!subj.toLowerCase().includes(opts.subjectIncludes.trim().toLowerCase())) {
      continue;
    }
    if (!msg.source) {
      continue;
    }
    const parsed = await simpleParser(msg.source);
    const bodyText = mailBodyPlainText(parsed);
    const code = extractOtpCodeFromMailBody(bodyText, opts.codeLength);
    if (code) {
      const seqRaw = (msg as { seq?: unknown }).seq;
      const seq = typeof seqRaw === "number" ? seqRaw : undefined;
      candidates.push({ internalDate, code, subj, fromList, seq, uid: msg.uid });
    }
  }
  if (candidates.length === 0) {
    return null;
  }
  candidates.sort((a, b) => {
    const byTime = b.internalDate.getTime() - a.internalDate.getTime();
    if (byTime !== 0) {
      return byTime;
    }

    return (b.seq ?? 0) - (a.seq ?? 0);
  });
  const best = candidates[0]!;
  console.log(JSON.stringify({ imap: "matched_message", subject: best.subj, candidateCount: candidates.length }));
  await deleteCodeMessages(
    client,
    candidates.map((candidate) => candidate.uid),
  );

  return best.code;
}

/** Крутит `tryReadCodeFromRecentInbox`, пока не истечёт `waitTimeoutMs`. Письма ещё нет → `null` на тик, не ошибка. */
async function waitForAccessCodeViaImap(opts: ImapWaitOpts): Promise<string> {
  const deadline = Date.now() + opts.waitTimeoutMs;
  const client = new ImapFlow({
    host: opts.host,
    port: opts.port,
    secure: opts.secure,
    tls: { rejectUnauthorized: opts.tlsRejectUnauthorized },
    auth: { user: opts.user, pass: opts.password },
    logger: false,
  });
  await client.connect();
  try {
    let attempt = 0;
    while (Date.now() < deadline) {
      attempt += 1;
      try {
        const code = await tryReadCodeFromRecentInbox(client, opts);
        if (code) {
          return code;
        }
        console.log(JSON.stringify({ imap: "poll_no_code_yet", attempt }));
      } catch (e: unknown) {
        console.error(JSON.stringify({ imap: "poll_error", attempt, error: String(e) }));
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        break;
      }
      await new Promise((r) => setTimeout(r, Math.min(opts.pollIntervalMs, remaining)));
    }
  } finally {
    try {
      await client.logout();
    } catch {
      /* ignore */
    }
  }
  throw new Error(
    `IMAP: не дождались письма с кодом за ${opts.waitTimeoutMs} ms (отправитель ${opts.expectedSender}, тема «…${opts.subjectIncludes}…»).`,
  );
}

/**
 * Тройка `TORROW_IMAP_HOST` / `USER` / `PASSWORD` заполнена.
 * Soft-probe для `openExampleAuthSession`: нет тройки → сразу stdin, без ошибки.
 */
export function imapOtpTripleEnvComplete(): boolean {
  const host = process.env.TORROW_IMAP_HOST?.trim();
  const user = process.env.TORROW_IMAP_USER?.trim();
  const password = process.env.TORROW_IMAP_PASSWORD?.trim();

  return !!(host && user && password);
}

/**
 * Письмо на `accountName` приходит в ящик `TORROW_IMAP_USER`: тот же адрес или его подадрес `local+tag@domain`
 * (новые учётные записи для живого примера регистрации). Без учёта регистра.
 */
export function isImapMailboxAddress(accountName: string, imapUser: string): boolean {
  const account = accountName.trim().toLowerCase();
  const mailbox = imapUser.trim().toLowerCase();

  return account === mailbox || account.replace(/\+[^@]*@/, "@") === mailbox;
}

/**
 * Можно ли пробовать IMAP для данного OTP-аккаунта без `exit`.
 * Нет IMAP / не Email / `accountName` не адрес ящика `IMAP_USER` → `false` → stdin.
 */
export function canTryImapEmailOtpForAccount(account: { accountName: string; accountType: string }): boolean {
  if (!imapOtpTripleEnvComplete()) {
    return false;
  }
  if (account.accountType !== AccountType.Email) {
    return false;
  }

  return isImapMailboxAddress(account.accountName, process.env.TORROW_IMAP_USER!);
}

/**
 * Можно ли пробовать IMAP в `openExampleAuthSession` без `exit` (owner: `TORROW_AUTH_ACCOUNT_*`).
 * Нет IMAP / не Email / `ACCOUNT_NAME` ≠ `IMAP_USER` → `false` → stdin.
 * Жёсткая проверка (с `exit(1)`) — внутри {@link createImapObtainCodeFromEnv}.
 */
export function canTryImapEmailOtpFromEnv(): boolean {
  if (!imapOtpTripleEnvComplete()) {
    return false;
  }
  const accountName = process.env.TORROW_AUTH_ACCOUNT_NAME?.trim();
  const accountType = process.env.TORROW_AUTH_ACCOUNT_TYPE?.trim();
  if (!accountName || !accountType) {
    return false;
  }

  return canTryImapEmailOtpForAccount({ accountName, accountType });
}

/**
 * IMAP-конфиг из env.
 * Ни одной из тройки — `null` (IMAP не настроен).
 * Задана частично — `exit(1)`: полунастройка почти всегда баг в `.env`.
 */
export function readImapOtpConfigFromEnv(): ImapEnvConfig | null {
  const host = process.env.TORROW_IMAP_HOST?.trim();
  const user = process.env.TORROW_IMAP_USER?.trim();
  const password = process.env.TORROW_IMAP_PASSWORD?.trim();
  if (!host && !user && !password) {
    return null;
  }
  if (!host || !user || !password) {
    console.error(
      "Для IMAP задай все три: TORROW_IMAP_HOST, TORROW_IMAP_USER, TORROW_IMAP_PASSWORD (или убери неполный набор).",
    );
    process.exit(1);
  }

  return {
    host,
    port: parsePositiveInt(process.env.TORROW_IMAP_PORT, DEFAULT_IMAP_PORT),
    secure: parseBool(process.env.TORROW_IMAP_SECURE, true),
    tlsRejectUnauthorized: parseBool(process.env.TORROW_IMAP_TLS_REJECT_UNAUTHORIZED, true),
    user,
    password,
    pollIntervalMs: parsePositiveInt(process.env.TORROW_MAIL_POLL_INTERVAL_MS, DEFAULT_POLL_MS),
    waitTimeoutMs: parsePositiveInt(process.env.TORROW_MAIL_WAIT_TIMEOUT_MS, DEFAULT_WAIT_MS),
    expectedSender: process.env.TORROW_MAIL_SENDER?.trim() || DEFAULT_MAIL_SENDER,
    subjectIncludes: process.env.TORROW_MAIL_SUBJECT_INCLUDES?.trim() || DEFAULT_MAIL_SUBJECT_TOKEN,
  };
}

/**
 * Фабрика **`getCode`**: IMAP до письма с кодом для заданного аккаунта.
 * Строго: тройка IMAP + Email + `accountName` ≡ `IMAP_USER`, иначе `exit(1)`.
 */
export function createImapObtainCodeForAccount(account: {
  accountName: string;
  accountType: string;
}): (ctx: GetCodeContext) => Promise<string> {
  requireEnv("TORROW_IMAP_HOST");
  requireEnv("TORROW_IMAP_USER");
  requireEnv("TORROW_IMAP_PASSWORD");
  if (account.accountType !== AccountType.Email) {
    console.error(`IMAP Email OTP: нужен accountType=Email. Сейчас: "${account.accountType}".`);
    process.exit(1);
  }
  const imapUser = process.env.TORROW_IMAP_USER!.trim();
  if (!isImapMailboxAddress(account.accountName, imapUser)) {
    console.error(
      [
        "IMAP Email OTP: accountName должен совпадать с TORROW_IMAP_USER (без учёта регистра).",
        `Сейчас: accountName="${account.accountName}", TORROW_IMAP_USER="${imapUser}".`,
      ].join("\n"),
    );
    process.exit(1);
  }

  const imapTemplate = readImapOtpConfigFromEnv();
  if (!imapTemplate) {
    console.error("Ветка IMAP-OTP: задай все три TORROW_IMAP_HOST, TORROW_IMAP_USER, TORROW_IMAP_PASSWORD.");
    process.exit(1);
  }

  return async (ctx) => {
    const codeLength = ctx.challenge.codeLength && ctx.challenge.codeLength > 0 ? ctx.challenge.codeLength : 6;

    // Отсечка «старых» писем здесь, а не в onCodeSent: getCode зовут уже после sendCode.
    const mailAfter = new Date();
    console.log(
      JSON.stringify({
        imap: "waiting_for_mail",
        host: imapTemplate.host,
        port: imapTemplate.port,
        pollIntervalMs: imapTemplate.pollIntervalMs,
        waitTimeoutMs: imapTemplate.waitTimeoutMs,
        accountName: account.accountName,
        codeLength,
      }),
    );
    const code = await waitForAccessCodeViaImap({
      ...imapTemplate,
      mailAfter,
      codeLength,
      recipient: account.accountName.trim().toLowerCase(),
    });
    console.log(JSON.stringify({ imap: "code_received" }));

    return code;
  };
}

/**
 * Фабрика **`getCode`**: IMAP до письма с кодом (owner: `TORROW_AUTH_ACCOUNT_*`).
 * Строго: тройка IMAP + `TYPE=Email` + `ACCOUNT_NAME` ≡ `IMAP_USER`, иначе `exit(1)`.
 * Для soft-ветки сначала зови {@link canTryImapEmailOtpFromEnv}.
 */
export function createImapObtainCodeFromEnv(): (ctx: GetCodeContext) => Promise<string> {
  return createImapObtainCodeForAccount(readTorrowAuthAccountFromEnv());
}
