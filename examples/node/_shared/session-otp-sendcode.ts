/**
 * Env + дружелюбные ошибки / логи над OTP для examples.
 *
 * Не вызывает API. Собирает аккаунт и поля `sendCode` / `loginWithOtp` из `TORROW_AUTH_*`,
 * печатает итог `onCodeSent` и человекочитаемые ошибки лимита / Basic.
 *
 * Колбэки **`getCode`** — в `session-otp-email.ts` (IMAP) и `session-otp-interactive.ts` (stdin).
 */
import { type LoginChallenge, type AuthAccount } from "@torrow/sdk-auth";
import {
  AuthScope,
  AuthCaptchaType,
  ApiErrorName,
  TorrowSdkError,
  TorrowSdkErrorDomain,
  OtpErrorReason,
  AccountType,
  DefaultAuthScopes,
  resolveAccountRegionStorageId,
  parseAuthCaptchaType as parseAuthCaptchaTypeWire,
  parseAuthScope as parseAuthScopeWire,
  parseSendCodeAccountType as parseSendCodeAccountTypeWire,
  parseVerificationMethod as parseVerificationMethodWire,
  VerificationMethod,
  type SendCodeAccountType,
} from "@torrow/sdk-client";
import { requireEnv } from "./session-env.js";

/** `TORROW_AUTH_LANGUAGE` → `SendCodeReq.language`. Пусто → `ru`. */
function languageFromAuthEnv(): string {
  return process.env.TORROW_AUTH_LANGUAGE?.trim() || "ru";
}

/** `TORROW_AUTH_REGION_STORAGE_ID` → явный регион (integer) или `undefined`; мусор → `exit(1)`. */
export function regionStorageIdFromAuthEnv(): number | undefined {
  const regionRaw = process.env.TORROW_AUTH_REGION_STORAGE_ID?.trim();
  if (!regionRaw) {
    return undefined;
  }
  const regionStorageId = Number.parseInt(regionRaw, 10);
  if (!Number.isFinite(regionStorageId)) {
    console.error("TORROW_AUTH_REGION_STORAGE_ID must be an integer");
    process.exit(1);
  }

  return regionStorageId;
}

/** `TORROW_AUTH_COUNTRY` — ISO-код страны учётной записи (`RU`, `KZ`, …); пусто → `undefined`. */
export function countryFromAuthEnv(): string | undefined {
  return process.env.TORROW_AUTH_COUNTRY?.trim() || undefined;
}

/**
 * Регион учётной записи по правилу SDK: `TORROW_AUTH_REGION_STORAGE_ID` → `TORROW_AUTH_COUNTRY` → страна по номеру
 * телефона → `70`. Неизвестная страна → `exit(1)`. Регион фиксируется при первом входе нового аккаунта.
 */
export function resolveRegionFromAuthEnv(account: { accountType: SendCodeAccountType; accountName: string }): number {
  try {
    return resolveAccountRegionStorageId({
      regionStorageId: regionStorageIdFromAuthEnv(),
      country: countryFromAuthEnv(),
      accountType: account.accountType,
      accountName: account.accountName,
    });
  } catch {
    console.error(
      `TORROW_AUTH_COUNTRY: неизвестный ISO-код страны "${countryFromAuthEnv()}" (см. listAccountCountries).`,
    );
    process.exit(1);
  }
}

/** `TORROW_AUTH_CAPTCHA` — токен капчи в `sendCode`, если сервер её потребовал. */
function captchaFromAuthEnv(): string | undefined {
  return process.env.TORROW_AUTH_CAPTCHA?.trim() || undefined;
}

/** `TORROW_AUTH_INVITE_SESSION_ID` — вход по инвайту, не обычный OTP. */
function inviteSessionIdFromAuthEnv(): string | undefined {
  return process.env.TORROW_AUTH_INVITE_SESSION_ID?.trim() || undefined;
}

/**
 * Лимит `sendCode` (CODE_REQUEST_LIMIT_EXCEEDED): сколько ждать и что старый sessionId/код уже бесполезны.
 * Чужой error — no-op (не глушим остальные исключения).
 */
export function printSendCodeRateLimitExceeded(err: unknown): void {
  let retryAfterSeconds: number | undefined;
  if (
    err instanceof TorrowSdkError &&
    err.detail?.domain === TorrowSdkErrorDomain.Otp &&
    err.detail.reason === OtpErrorReason.CodeRequestLimitExceeded
  ) {
    retryAfterSeconds = err.detail.retryAfterSeconds;
  } else {
    const body = err instanceof TorrowSdkError ? err.getSensitiveDetails().body : err;
    if (
      body === null ||
      typeof body !== "object" ||
      (body as { name?: unknown }).name !== ApiErrorName.CodeRequestLimit
    ) {
      return;
    }
    const parameters = (body as { parameters?: { minutes?: unknown; seconds?: unknown } }).parameters;
    const safeNumber = (value: unknown) => {
      const number =
        typeof value === "number"
          ? value
          : typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value)
            ? Number(value)
            : undefined;

      return number !== undefined && Number.isFinite(number) && number >= 0 ? number : undefined;
    };
    const minutes = safeNumber(parameters?.minutes);
    const seconds = safeNumber(parameters?.seconds);
    if (minutes !== undefined || seconds !== undefined) {
      retryAfterSeconds = (minutes ?? 0) * 60 + (seconds ?? 0);
    }
  }
  console.error("Ошибка sendCode: превышен лимит запросов кода.");
  console.error(
    retryAfterSeconds !== undefined && Number.isFinite(retryAfterSeconds)
      ? `Повтор примерно через ${retryAfterSeconds} сек.`
      : "Точное время ожидания сервер не передал.",
  );
}

/** Объяснение отсутствия Basic без печати произвольного сообщения сервера. */
export function printRequestTokenAuthHeaderMissing(err: TorrowSdkError): void {
  if (err.detail?.domain !== TorrowSdkErrorDomain.Otp || err.detail.reason !== OtpErrorReason.AuthHeaderMissing) {
    return;
  }
  console.error(
    "AUTH_HEADER_MISSING: проверь appCredentials / TORROW_CLIENT_ID+TORROW_CLIENT_SECRET либо DEFAULT_APP_CREDENTIALS.",
  );
}

/**
 * Тип аккаунта для `sendCode` / `loginWithOtp` — **только** из env, без угадывания по `@` в имени.
 * Что написали в env type-ключе, то и уйдёт на сервер. Пусто → `exit(1)`.
 */
export function sendCodeAccountTypeFromEnv(
  rawAccountTypeEnv: string | undefined = process.env.TORROW_AUTH_ACCOUNT_TYPE,
  typeEnvKey = "TORROW_AUTH_ACCOUNT_TYPE",
): SendCodeAccountType {
  const explicit = parseSendCodeAccountTypeFromEnv(rawAccountTypeEnv, typeEnvKey);
  if (explicit !== undefined) {
    return explicit;
  }
  console.error(`Set ${typeEnvKey} (${[AccountType.Phone, AccountType.Email].join(" | ")})`);
  process.exit(1);
}

/**
 * Разбор типа аккаунта для OTP. Допустимы только **Phone** | **Email**.
 * Пустой env → `undefined`. **Telegram** — не sendCode.
 */
function parseSendCodeAccountTypeFromEnv(
  raw: string | undefined,
  typeEnvKey = "TORROW_AUTH_ACCOUNT_TYPE",
): SendCodeAccountType | undefined {
  const t = raw?.trim();
  if (!t) {
    return undefined;
  }
  const otp = parseSendCodeAccountTypeWire(t);
  if (otp) {
    return otp;
  }
  if (t.toLowerCase() === AccountType.Telegram.toLowerCase()) {
    console.error(
      `${typeEnvKey}=Telegram не для sendCode. Deep-link: examples/node/auth/functional/login-with-link.ts`,
    );
    process.exit(1);
  }
  console.error(
    `${typeEnvKey} для sendCode: только ${[AccountType.Phone, AccountType.Email].join(" или ")}. Got: "${t}".`,
  );
  process.exit(1);
}

/**
 * Аккаунт для `TorrowAuth.loginWithOtp`:
 * **`TORROW_AUTH_ACCOUNT_NAME`** + **`TORROW_AUTH_ACCOUNT_TYPE`** (или другие ключи через args); для основного
 * аккаунта — необязательный **`TORROW_AUTH_COUNTRY`** (ISO-код страны → регион учётной записи).
 * Пустые/неверные → `exit(1)`.
 */
export function readTorrowAuthAccountFromEnv(
  nameEnvKey = "TORROW_AUTH_ACCOUNT_NAME",
  typeEnvKey = "TORROW_AUTH_ACCOUNT_TYPE",
): AuthAccount {
  const country = nameEnvKey === "TORROW_AUTH_ACCOUNT_NAME" ? countryFromAuthEnv() : undefined;

  return {
    accountName: requireEnv(nameEnvKey).trim(),
    accountType: sendCodeAccountTypeFromEnv(process.env[typeEnvKey], typeEnvKey),
    ...(country ? { country } : {}),
  };
}

/**
 * Peer OTP: **`TORROW_PEER_AUTH_ACCOUNT_NAME`** + **`TORROW_PEER_AUTH_ACCOUNT_TYPE`**.
 * Оба пусты → `undefined` (peer-сессия не через OTP-аккаунт).
 * Задан только один → `exit(1)`.
 */
export function readPeerTorrowAuthAccountFromEnv(): AuthAccount | undefined {
  const name = process.env.TORROW_PEER_AUTH_ACCOUNT_NAME?.trim();
  const typeRaw = process.env.TORROW_PEER_AUTH_ACCOUNT_TYPE?.trim();
  if (!name && !typeRaw) {
    return undefined;
  }
  if (!name || !typeRaw) {
    console.error(
      "Для peer OTP задай оба: TORROW_PEER_AUTH_ACCOUNT_NAME и TORROW_PEER_AUTH_ACCOUNT_TYPE (Phone|Email).",
    );
    process.exit(1);
  }

  return readTorrowAuthAccountFromEnv("TORROW_PEER_AUTH_ACCOUNT_NAME", "TORROW_PEER_AUTH_ACCOUNT_TYPE");
}

/** `TORROW_AUTH_SCOPES_JSON` → `AuthScope[]` для TokenReq. Битый JSON / неизвестный scope → дефолты, не exit. */
function parseScopesJson(raw: string | undefined): AuthScope[] {
  if (!raw?.trim()) {
    return [...DefaultAuthScopes];
  }
  try {
    const v = JSON.parse(raw) as unknown;
    if (Array.isArray(v) && v.every((x) => typeof x === "string")) {
      const scopes: AuthScope[] = [];
      for (let i = 0; i < v.length; i += 1) {
        const match = parseAuthScopeWire(v[i]);
        if (!match) {
          console.error(
            `TORROW_AUTH_SCOPES_JSON[${i}] must be one of: ${Object.values(AuthScope).join(", ")}. Got: "${v[i]}". Using defaults.`,
          );

          return [...DefaultAuthScopes];
        }
        scopes.push(match);
      }

      return scopes.length > 0 ? scopes : [...DefaultAuthScopes];
    }
  } catch {
    /* fall through */
  }
  console.error(
    `TORROW_AUTH_SCOPES_JSON must be a JSON array of AuthScope (${Object.values(AuthScope).join(", ")}); using defaults.`,
  );

  return [...DefaultAuthScopes];
}

/**
 * `onCodeSent`: куда ушёл код и какой длины ждать ввод.
 * MTS Mobile ID — цифр может не быть: SDK сам поллит `requestToken`, пока status Pending.
 */
export function logSendCodeSummary(result: LoginChallenge): void {
  const name = result.accountName.trim();
  const type = result.accountType;
  const method = result.usedMethod;
  const codeLen =
    typeof result.codeLength === "number" && result.codeLength > 0 ? ` (длина кода: ${result.codeLength})` : "";

  if (method === VerificationMethod.MtsMobileId) {
    const poll =
      typeof result.pollIntervalSeconds === "number" && result.pollIntervalSeconds > 0
        ? ` Полли requestToken каждые ~${result.pollIntervalSeconds}с, пока TokenResp.status === Pending.`
        : " Полли requestToken, пока TokenResp.status === Pending.";
    console.log(`MTS Mobile ID для ${name}${codeLen}.${poll}`);

    return;
  }
  if (method === VerificationMethod.TelegramGateway) {
    console.log(`Код отправлен через Telegram Gateway на ${name}${codeLen}`);

    return;
  }
  if (method === VerificationMethod.FlashCall) {
    console.log(`Flash-call на ${name}${codeLen}: введи цифры из входящего номера`);

    return;
  }
  if (method === VerificationMethod.Sms || type === AccountType.Phone) {
    console.log(`Отправлен sms с кодом доступа на телефон ${name}${codeLen}`);

    return;
  }
  if (type === AccountType.Email) {
    console.log(`Отправлен email с кодом доступа на почтовый ящик ${name}${codeLen}`);

    return;
  }
  console.log(`Код доступа отправлен (${method ?? type}): ${name}${codeLen}`);
}

/** Неизвестный `VerificationMethod` в env — сразу `exit(1)`, без молчаливого fallback. */
function parseVerificationMethodOrExit(raw: string, envLabel: string): VerificationMethod {
  const match = parseVerificationMethodWire(raw);
  if (!match) {
    console.error(`${envLabel} must be one of: ${Object.values(VerificationMethod).join(", ")}. Got: "${raw.trim()}".`);
    process.exit(1);
  }

  return match;
}

/** `TORROW_AUTH_PREFERRED_METHOD` → `SendCodeReq.preferredMethod`. */
function preferredMethodFromEnv(): VerificationMethod | undefined {
  const raw = process.env.TORROW_AUTH_PREFERRED_METHOD?.trim();
  if (!raw) {
    return undefined;
  }

  return parseVerificationMethodOrExit(raw, "TORROW_AUTH_PREFERRED_METHOD");
}

/** `TORROW_AUTH_CAPTCHA_TYPE` → `SendCodeReq.captchaType`. */
function captchaTypeFromEnv(): AuthCaptchaType | undefined {
  const raw = process.env.TORROW_AUTH_CAPTCHA_TYPE?.trim();
  if (!raw) {
    return undefined;
  }
  const match = parseAuthCaptchaTypeWire(raw);
  if (!match) {
    console.error(
      `TORROW_AUTH_CAPTCHA_TYPE must be one of: ${Object.values(AuthCaptchaType).join(", ")}. Got: "${raw}".`,
    );
    process.exit(1);
  }

  return match;
}

/**
 * `TORROW_AUTH_SUPPORTED_METHODS_JSON` — JSON-массив `VerificationMethod`
 * (для телефона предпочтительно `["TelegramGateway","MtsMobileId","Sms"]`) → `SendCodeReq.supportedMethods`.
 * Порядок массива задаёт приоритет способов и сохраняется при передаче серверу.
 * Без этого env сервер не выберет out-of-band вроде **`MtsMobileId`**.
 */
function supportedMethodsFromEnv(): VerificationMethod[] | undefined {
  const raw = process.env.TORROW_AUTH_SUPPORTED_METHODS_JSON?.trim();
  if (!raw) {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    console.error(
      'TORROW_AUTH_SUPPORTED_METHODS_JSON must be a JSON array of VerificationMethod strings, e.g. ["TelegramGateway","MtsMobileId","Sms"].',
    );
    process.exit(1);
  }
  if (!Array.isArray(parsed) || !parsed.every((x) => typeof x === "string")) {
    console.error(
      'TORROW_AUTH_SUPPORTED_METHODS_JSON must be a JSON array of strings, e.g. ["TelegramGateway","MtsMobileId","Sms"].',
    );
    process.exit(1);
  }
  if (parsed.length === 0) {
    return undefined;
  }

  return parsed.map((s, i) => parseVerificationMethodOrExit(s, `TORROW_AUTH_SUPPORTED_METHODS_JSON[${i}]`));
}

/** Поля OTP-логина из стандартных env примеров (без вызова API). `scopes` нужны TokenReq, не sendCode. */
export function otpLoginOptionsFromAuthEnv(
  accountName: string,
  accountType: SendCodeAccountType,
): {
  accountName: string;
  type: SendCodeAccountType;
  language: string;
  regionStorageId: number;
  scopes: AuthScope[];
  captcha?: string;
  captchaType?: AuthCaptchaType;
  inviteSessionId?: string;
  preferredMethod?: VerificationMethod;
  supportedMethods?: VerificationMethod[];
} {
  const captcha = captchaFromAuthEnv();
  const captchaType = captchaTypeFromEnv();
  const inviteSessionId = inviteSessionIdFromAuthEnv();
  const preferredMethod = preferredMethodFromEnv();
  const supportedMethods = supportedMethodsFromEnv();

  return {
    accountName: accountName.trim(),
    type: accountType,
    language: languageFromAuthEnv(),
    regionStorageId: resolveRegionFromAuthEnv({ accountType, accountName: accountName.trim() }),
    scopes: parseScopesJson(process.env.TORROW_AUTH_SCOPES_JSON),
    ...(captcha ? { captcha } : {}),
    ...(captchaType ? { captchaType } : {}),
    ...(inviteSessionId ? { inviteSessionId } : {}),
    ...(preferredMethod ? { preferredMethod } : {}),
    ...(supportedMethods ? { supportedMethods } : {}),
  };
}

/**
 * Тело `sendCode` из тех же env, что {@link otpLoginOptionsFromAuthEnv}.
 * `scopes` выкидываем: они только в TokenReq.
 */
export function buildSendCodeReqFromAuthEnv(
  accountName: string,
  accountType: SendCodeAccountType,
): {
  accountName: string;
  type: SendCodeAccountType;
  language: string;
  regionStorageId: number;
  captcha?: string;
  captchaType?: AuthCaptchaType;
  inviteSessionId?: string;
  preferredMethod?: VerificationMethod;
  supportedMethods?: VerificationMethod[];
} {
  const { scopes: _scopes, ...sendBody } = otpLoginOptionsFromAuthEnv(accountName, accountType);

  return sendBody;
}
