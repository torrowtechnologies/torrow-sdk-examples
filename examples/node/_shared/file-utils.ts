import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SHARED_DIR = dirname(fileURLToPath(import.meta.url));

/** Байты файла из `examples/node/_shared` (например `Bot.jpg`). */
export async function readSharedAssetBytes(fileName: string): Promise<Uint8Array> {
  return new Uint8Array(await readFile(join(SHARED_DIR, fileName)));
}

/** GET по публичному или presigned download URL. */
export async function downloadBytes(url: string): Promise<Uint8Array> {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`GET download failed: ${resp.status} ${resp.statusText}`);
  }

  return new Uint8Array(await resp.arrayBuffer());
}

/**
 * Скачивает файл по `url` из `storage.get*Info` и сравнивает байты с загруженными.
 * `null` (файла нет) или пустой `url` — ошибка: проверка требует существующего файла.
 */
export async function assertFileInfoBytes(
  info: { url?: string | null } | null,
  expected: Uint8Array,
  context: string,
): Promise<void> {
  if (!info?.url) {
    throw new Error(`${context}: нет файла или url для скачивания`);
  }
  const downloaded = await downloadBytes(info.url);
  assertBytesEqual(expected, downloaded, context);
  console.log(`${context}: ${downloaded.length} B — байты совпадают`);
}

/** Побайтовое сравнение после upload → download в примерах. */
export function assertBytesEqual(uploaded: Uint8Array, downloaded: Uint8Array, context: string): void {
  if (uploaded.length !== downloaded.length) {
    throw new Error(`${context}: size mismatch (uploaded ${uploaded.length} B, downloaded ${downloaded.length} B)`);
  }
  for (let i = 0; i < uploaded.length; i++) {
    if (uploaded[i] !== downloaded[i]) {
      throw new Error(`${context}: byte mismatch at offset ${i}`);
    }
  }
}
