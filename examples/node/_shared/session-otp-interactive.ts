/**
 * Стратегия **`getCode`**: ввод OTP с клавиатуры (stdin TTY).
 *
 * Сам логин здесь не делается — только колбэк «спроси цифры у человека».
 * Полный вход: **`TorrowAuth.loginWithOtp`** / **`openExampleAuthSession`**.
 *
 * Промпт идёт в **stderr**, чтобы JSON на stdout не смешивался с «Введите код».
 * Pipe без TTY (CI, `</dev/null`) — `exit(1)`; для email без человека нужен IMAP.
 */
import { createInterface } from "node:readline/promises";
import { stdin as input, stderr as output } from "node:process";
import type { GetCodeContext } from "@torrow/sdk-auth";
import { AccountType, type SendCodeAccountType } from "@torrow/sdk-client";

/** Без TTY ввести код нельзя — сразу падаем, а не висим на `rl.question`. */
export function assertStdinTtyForOtp(): void {
  if (!input.isTTY) {
    console.error(
      [
        "Нужен интерактивный терминал (stdin TTY) для ввода кода OTP.",
        "Запусти пример в консоли без перенаправления stdin или настрой только IMAP (полный TORROW_IMAP_* + Email).",
      ].join("\n"),
    );
    process.exit(1);
  }
}

/**
 * Спрашивает код, пока не введут ровно N цифр (до 5 попыток).
 * @param expectedDigits длина из `SendCodeResp.codeLength` (мусор → 6).
 */
export async function promptOtpCodeFromStdin(expectedDigits: number): Promise<string> {
  assertStdinTtyForOtp();
  const digits = Number.isFinite(expectedDigits) && expectedDigits > 0 ? Math.trunc(expectedDigits) : 6;
  const pattern = new RegExp(`^\\d{${digits}}$`);
  const rl = createInterface({ input, output });
  try {
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const line = await rl.question(`Введите код (${digits} цифр): `);

      // BOM с Windows-консоли / копипаста из письма.
      const trimmed = line.trim().replace(/^\uFEFF/, "");
      if (pattern.test(trimmed)) {
        return trimmed;
      }
      output.write(`Нужно ровно ${digits} цифр. Попытка ${attempt}/5.\n`);
    }
    console.error("Превышено число попыток ввода кода.");
    process.exit(1);
  } finally {
    rl.close();
  }
}

/**
 * Фабрика **`getCode`** для `TorrowAuth.loginWithOtp`: OTP со **stdin**.
 *
 * SDK зовёт только когда нужны цифры (SMS/email или SMS после Mobile ID).
 * Текст «код ушёл на …» — в **`onCodeSent`**; здесь только ввод.
 *
 * @param accountType — fallback длины, если в `ctx` нет `codeLength`: Phone → 4, Email → 6.
 */
export function createStdinObtainCode(accountType: SendCodeAccountType): (ctx: GetCodeContext) => Promise<string> {
  const fallbackDigits = accountType === AccountType.Email ? 6 : 4;

  return async (ctx) => {
    const length = ctx.challenge.codeLength;
    const digits = typeof length === "number" && length > 0 ? length : fallbackDigits;

    return promptOtpCodeFromStdin(digits);
  };
}
