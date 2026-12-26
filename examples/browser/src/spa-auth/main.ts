/**
 * B3 — SPA OTP: loginWithOtp + LocalStorageTokenStorage.
 * Ключ разработчика — константа `appCredentials`; без неё SDK входит на встроенном ключе.
 *
 * Выбор страны: список `listAccountCountries` (флаг, название, +код), поиск `searchAccountCountries`, предвыбор
 * по `navigator.language`. Страна задаёт регион новой учётной записи (`account.country`) и для телефона, и для
 * email; вставленный номер с «+» переключает страну (`parsePhoneAccount`).
 */
import { LocalStorageTokenStorage, TorrowAuth, type AuthResult } from "@torrow/sdk-auth";
import {
  AccountType,
  DeviceType,
  OtpErrorReason,
  TorrowSdkError,
  TorrowSdkErrorDomain,
  VerificationMethod,
  buildPhoneAccountName,
  defaultAccountCountry,
  listAccountCountries,
  parsePhoneAccount,
  parseSendCodeAccountType,
  searchAccountCountries,
  type AccountCountry,
  type AppCredentials,
} from "@torrow/sdk-client";
import { browserApiBaseUrl, browserDeviceId, createLogger, formatError, requiredInput } from "../shared.js";

const STORAGE_KEY = "torrow.browser.spa-auth.session";

/**
 * Ключ разработчика. `undefined` — встроенный ключ SDK: он для знакомства и разработки. До выпуска продукта получите
 * собственный (бесплатно, README «Ключ разработчика и токены в странице») и впишите его сюда:
 * `{ clientId: "…", clientSecret: "…" }`. Секрет увидит любой посетитель страницы: ключ обозначает продукт, а не
 * защищает его.
 */
const appCredentials: AppCredentials | undefined = undefined;

const logEl = document.querySelector<HTMLElement>("#log")!;
const log = createLogger(logEl);
const loginForm = document.querySelector<HTMLFormElement>("#login-form")!;
const codeForm = document.querySelector<HTMLFormElement>("#code-form")!;
const connectBtn = document.querySelector<HTMLButtonElement>("#connect-btn")!;
const refreshBtn = document.querySelector<HTMLButtonElement>("#refresh-btn")!;
const logoutBtn = document.querySelector<HTMLButtonElement>("#logout-btn")!;
const profilesBtn = document.querySelector<HTMLButtonElement>("#profiles-btn")!;

const countrySearch = loginForm.elements.namedItem("countrySearch") as HTMLInputElement;
const countrySelect = loginForm.elements.namedItem("country") as HTMLSelectElement;
const accountNameInput = loginForm.elements.namedItem("accountName") as HTMLInputElement;

// Список стран на языке браузера; предвыбор — по региону локали (иначе Россия).
const countries = listAccountCountries({ language: navigator.language });

function renderCountries(list: readonly AccountCountry[], selectedCode: string): void {
  countrySelect.replaceChildren(
    ...list.map((country) => new Option(`${country.flag} ${country.name} +${country.dialCode}`, country.code)),
  );
  countrySelect.value = list.some((country) => country.code === selectedCode) ? selectedCode : (list[0]?.code ?? "");
}

renderCountries(countries, defaultAccountCountry(navigator.language).code);
countrySearch.addEventListener("input", () => {
  renderCountries(searchAccountCountries(countries, countrySearch.value), countrySelect.value);
});

// Вставлен полный номер с «+»: переключить страну и оставить в поле национальную часть.
accountNameInput.addEventListener("change", () => {
  const value = accountNameInput.value.trim();
  const parsed = value.startsWith("+") ? parsePhoneAccount(value) : undefined;
  if (parsed) {
    countrySearch.value = "";
    renderCountries(countries, parsed.country.code);
    accountNameInput.value = parsed.nationalNumber;
  }
});

const tokenStorage = new LocalStorageTokenStorage(STORAGE_KEY);
let auth: AuthResult | undefined;
let pendingCodeResolve: ((code: string) => void) | undefined;

function deviceInfo() {
  return {
    deviceId: browserDeviceId(),
    deviceType: DeviceType.Desktop,
  };
}

function rememberAuth(result: AuthResult): void {
  auth = result;
  auth.session.onStatusChange((status) => {
    log(`onStatusChange → ${status}`);
  });
  log(`authenticated; status=${auth.session.status}`);
}

codeForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const code = requiredInput(codeForm, "code");
  pendingCodeResolve?.(code);
  pendingCodeResolve = undefined;
  codeForm.hidden = true;
});

loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void (async () => {
    try {
      // Ввод формы разбирается в член enum; Telegram и Undefined для sendCode недоступны.
      const accountType = parseSendCodeAccountType(requiredInput(loginForm, "accountType"));
      if (!accountType) {
        throw new Error("accountType: Phone | Email");
      }

      // Телефон: код выбранной страны + национальный номер; email — как введён. Страна → регион учётной записи.
      const country = countrySelect.value;
      const rawAccountName = requiredInput(loginForm, "accountName");
      const accountName =
        accountType === AccountType.Phone ? buildPhoneAccountName(country, rawAccountName) : rawAccountName;

      log("loginWithOtp…");
      const result = await TorrowAuth.loginWithOtp({
        baseUrl: browserApiBaseUrl(),
        userAgent: "torrow-sdk-browser/spa-auth",
        appCredentials,
        tokenStorage,
        deviceInfo: deviceInfo(),
        account: { accountType, accountName, country },

        // Порядок задаёт приоритет способов для телефона; фактический usedMethod выбирает сервер.
        supportedMethods:
          accountType === AccountType.Phone
            ? [VerificationMethod.TelegramGateway, VerificationMethod.MtsMobileId, VerificationMethod.Sms]
            : undefined,
        onCodeSent: (info) => {
          log(
            JSON.stringify(
              {
                event: "onCodeSent",
                usedMethod: info.usedMethod ?? null,
                codeLength: info.codeLength ?? null,
                accountType: info.accountType ?? null,
              },
              null,
              2,
            ),
          );
          const codeInput = codeForm.elements.namedItem("code");
          if (codeInput instanceof HTMLInputElement && info.codeLength) {
            codeInput.maxLength = info.codeLength;
          }
          if (info.usedMethod !== VerificationMethod.MtsMobileId) {
            codeForm.hidden = false;
            if (codeInput instanceof HTMLInputElement) {
              codeInput.focus();
            }
          }
        },
        getCode: async ({ challenge, attemptsLeft, lastError }) => {
          // Неверный код SDK спрашивает снова: lastError и остаток попыток — для подсказки в форме.
          log(
            lastError
              ? `Неверный код, попыток осталось: ${attemptsLeft ?? "?"} — введи код снова`
              : `getCode (length ${challenge.codeLength ?? "?"}) — введи код в форме`,
          );
          codeForm.hidden = false;

          return await new Promise<string>((resolve) => {
            pendingCodeResolve = resolve;
          });
        },
      });
      rememberAuth(result);

      // Новая учётная запись без пользователя → статус RegistrationRequired: дальше session.registerUser(...).
      const snap = result.session.getTokenSnapshot();
      log(
        JSON.stringify(
          {
            status: result.session.status,
            accessTokenPrefix: (snap.accessToken ?? "").slice(0, 12),
            refreshTokenPrefix: (snap.refreshToken ?? "").slice(0, 12),
            accessExpiresAtMs: snap.accessExpiresAtMs ?? null,
          },
          null,
          2,
        ),
      );
    } catch (error) {
      if (
        error instanceof TorrowSdkError &&
        error.detail?.domain === TorrowSdkErrorDomain.Otp &&
        error.detail.reason === OtpErrorReason.InvalidChallenge
      ) {
        log("Invalid OTP continuation; start a new login");

        return;
      }
      if (
        error instanceof TorrowSdkError &&
        error.detail?.domain === TorrowSdkErrorDomain.Otp &&
        error.detail.reason === OtpErrorReason.CodeRequestLimitExceeded
      ) {
        log("OTP rate limit exceeded");

        return;
      }
      if (
        error instanceof TorrowSdkError &&
        error.detail?.domain === TorrowSdkErrorDomain.Otp &&
        error.detail.reason === OtpErrorReason.AuthHeaderMissing
      ) {
        log("AUTH_HEADER_MISSING — проверь константу appCredentials");

        return;
      }
      log(formatError(error));
    }
  })();
});

connectBtn.addEventListener("click", () => {
  void (async () => {
    try {
      log("TorrowAuth.connect…");
      const result = await TorrowAuth.connect({
        baseUrl: browserApiBaseUrl(),
        userAgent: "torrow-sdk-browser/spa-auth",
        appCredentials,
        tokenStorage,
        deviceInfo: deviceInfo(),
      });
      rememberAuth(result);
    } catch (error) {
      log(formatError(error));
    }
  })();
});

refreshBtn.addEventListener("click", () => {
  void (async () => {
    try {
      if (!auth) {
        throw new Error("Сначала login / connect");
      }
      log("session.refresh()…");
      await auth.session.refresh();
      log(`ok; status=${auth.session.status}`);
    } catch (error) {
      log(formatError(error));
    }
  })();
});

logoutBtn.addEventListener("click", () => {
  void (async () => {
    try {
      if (!auth) {
        throw new Error("Сначала login / connect");
      }
      await auth.session.logout();
      auth = undefined;
      log("logged out");
    } catch (error) {
      log(formatError(error));
    }
  })();
});

profilesBtn.addEventListener("click", () => {
  void (async () => {
    try {
      if (!auth) {
        throw new Error("Сначала login / connect");
      }
      const profiles = await auth.client.user.profiles.list();
      log(JSON.stringify({ profileCount: profiles.length, firstId: profiles[0]?.id ?? null }, null, 2));
    } catch (error) {
      log(formatError(error));
    }
  })();
});
