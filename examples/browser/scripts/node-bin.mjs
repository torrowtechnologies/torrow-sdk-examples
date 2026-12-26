/**
 * Запуск CLI пакета из `node_modules` (vite, vitest) с нормализованной буквой диска на Windows:
 * `node scripts/node-bin.mjs <пакет> [аргументы…]`.
 *
 * vite и vitest приводят корень проекта к заглавной букве диска (`C:/…`). Если процесс стартовал из каталога со
 * строчной буквой (`c:\…` — так запускают VS Code и `npm --prefix` из него), CLI загружается по пути `c:\…`, и
 * один модуль оказывается в памяти дважды: у vitest `describe` падает с «Cannot read properties of undefined
 * (reading 'config')», у `vite build` — «No matching HTML proxy module found». Обёртка запускает CLI и задаёт рабочий
 * каталог с заглавной буквой диска. Убрать, когда vite и vitest станут сравнивать пути без учёта регистра диска.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

/** Путь с заглавной буквой диска на Windows; на других платформах — без изменений. */
const withUpperDrive = (value) =>
  process.platform === "win32" ? value.replace(/^[a-z]:/, (drive) => drive.toUpperCase()) : value;

const [packageName, ...args] = process.argv.slice(2);
if (!packageName) {
  process.stderr.write("Usage: node scripts/node-bin.mjs <package> [args…]\n");
  process.exit(1);
}
const projectDir = withUpperDrive(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."));

// Пакеты не экспортируют свой CLI подпутём, поэтому путь берётся из поля bin их package.json.
const packageDir = path.join(projectDir, "node_modules", packageName);
let cli;
try {
  const { bin } = JSON.parse(readFileSync(path.join(packageDir, "package.json"), "utf8"));
  const entry = typeof bin === "string" ? bin : bin?.[packageName];
  if (typeof entry !== "string") {
    throw new Error(`в package.json нет bin для ${packageName}`);
  }
  cli = path.join(packageDir, entry);
} catch (error) {
  process.stderr.write(
    `node-bin: не найден CLI пакета ${packageName} в ${packageDir} (выполните npm install): ${error.message}\n`,
  );
  process.exit(1);
}
const result = spawnSync(process.execPath, [cli, ...args], { cwd: projectDir, stdio: "inherit" });
if (result.error) {
  process.stderr.write(`node-bin: не удалось запустить ${cli}: ${result.error.message}\n`);
}

process.exit(result.status ?? 1);
