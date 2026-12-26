/**
 * **Канон:** справочник стран для экрана входа и регион учётной записи — без сети и без входа.
 *
 * Показывает, что нужно экрану входа: список стран (флаг, название, `+код`), поиск, страну по умолчанию из
 * локали, разбор вставленного номера, сборку `accountName` и правило региона, который уйдёт в `sendCode`:
 * явный регион → выбранная страна → страна по номеру телефона → `70`. Регион фиксируется при первом входе
 * навсегда, поэтому email-вход без страны получает `70`.
 *
 * Env: не нужен. Флоу: **`docs/guides/auth.md`** §«Регион учётной записи».
 */
import { strict as assert } from "node:assert";
import {
  AccountType,
  buildPhoneAccountName,
  defaultAccountCountry,
  listAccountCountries,
  parsePhoneAccount,
  resolveAccountRegionStorageId,
  searchAccountCountries,
} from "@torrow/sdk-client";

/** Язык интерфейса примера: названия стран и сортировка. */
const UI_LANGUAGE = "ru";
/** Локаль устройства для страны по умолчанию. */
const DEVICE_LOCALE = "kk-KZ";
/** Полные номера, которые пользователь мог вставить в поле телефона. */
const PASTED_KZ_PHONE = "+7 701 123 45 67";
const PASTED_RU_PHONE = "+7 999 123 45 67";

function main(): void {
  // 1. Список стран для выбора: готовые строки «флаг, название, +код».
  const countries = listAccountCountries({ language: UI_LANGUAGE });
  console.log(
    JSON.stringify({
      step: "list",
      count: countries.length,
      first: countries.slice(0, 3).map((country) => `${country.flag} ${country.name} +${country.dialCode}`),
    }),
  );
  assert.ok(countries.length > 200);

  // 2. Строка поиска: по названию на языке интерфейса и по телефонному коду.
  const byName = searchAccountCountries(countries, "каз").map((country) => country.code);
  const byDialCode = searchAccountCountries(countries, "+7").map((country) => country.code);
  console.log(JSON.stringify({ step: "search", byName, byDialCode }));
  assert.ok(byName.includes("KZ"));
  assert.deepEqual([...byDialCode].sort(), ["KZ", "RU"]);

  // 3. Предвыбор страны по локали устройства.
  const preselected = defaultAccountCountry(DEVICE_LOCALE, { language: UI_LANGUAGE });
  console.log(JSON.stringify({ step: "default", locale: DEVICE_LOCALE, country: preselected.code }));
  assert.equal(preselected.code, "KZ");

  // 4. Вставлен полный номер: страна переключается сама; +7 6xx/7xx — Казахстан, остальное +7 — Россия.
  const kz = parsePhoneAccount(PASTED_KZ_PHONE);
  const ru = parsePhoneAccount(PASTED_RU_PHONE);
  console.log(
    JSON.stringify({
      step: "parse",
      kz: { country: kz?.country.code, regionStorageId: kz?.country.regionStorageId, accountName: kz?.accountName },
      ru: { country: ru?.country.code, regionStorageId: ru?.country.regionStorageId, accountName: ru?.accountName },
    }),
  );
  assert.equal(kz?.country.regionStorageId, 71);
  assert.equal(ru?.country.regionStorageId, 70);

  // 5. Национальный номер из поля ввода + выбранная страна → accountName для loginWithOtp.
  const accountName = buildPhoneAccountName(preselected, "701 123-45-67");
  console.log(JSON.stringify({ step: "accountName", accountName }));
  assert.equal(accountName, "+77011234567");

  // 6. Регион, который SDK отправит в sendCode, по всем веткам правила.
  const regions = {
    explicit: resolveAccountRegionStorageId({ regionStorageId: 42, country: "KZ" }),
    country: resolveAccountRegionStorageId({ country: "KZ", accountType: AccountType.Email, accountName: "a@b.c" }),
    phone: resolveAccountRegionStorageId({ accountType: AccountType.Phone, accountName: PASTED_KZ_PHONE }),
    emailWithoutCountry: resolveAccountRegionStorageId({ accountType: AccountType.Email, accountName: "a@b.c" }),
  };
  console.log(JSON.stringify({ step: "region", ...regions }));
  assert.deepEqual(regions, { explicit: 42, country: 71, phone: 71, emailWithoutCountry: 70 });

  console.log("auth-account-countries — OK");
}

try {
  main();
} catch (e: unknown) {
  console.error("auth-account-countries — FAILED");
  console.error(e);
  process.exit(1);
}
