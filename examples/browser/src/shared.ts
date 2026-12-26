import { TorrowSdkError } from "@torrow/sdk-client";

/** Same-origin origin for Vite proxy (`/api` → Torrow). */
export function browserApiBaseUrl(): string {
  return window.location.origin;
}

export function formatError(error: unknown): string {
  if (error instanceof TorrowSdkError) {
    return JSON.stringify(
      {
        status: error.http?.status,
        apiErrorName: error.http?.apiErrorName ?? null,
        code: error.http?.apiCode ?? null,
        requestId: error.http?.requestId ?? null,
        message: error.message,
      },
      null,
      2,
    );
  }
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

export function createLogger(el: HTMLElement): (message: string) => void {
  return (message: string) => {
    const stamp = new Date().toISOString().slice(11, 19);
    el.textContent = `${el.textContent ? `${el.textContent}\n` : ""}[${stamp}] ${message}`;
  };
}

const DEVICE_KEY = "torrow.browser.examples.deviceId";

/** Stable Web deviceId for TokenSession (localStorage). */
export function browserDeviceId(): string {
  const existing = localStorage.getItem(DEVICE_KEY)?.trim();
  if (existing) {
    return existing;
  }
  const id = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `web-${Date.now().toString(16)}`;
  localStorage.setItem(DEVICE_KEY, id);

  return id;
}

export function requiredInput(form: HTMLFormElement, name: string): string {
  const value = new FormData(form).get(name);
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Поле «${name}» обязательно`);
  }

  return value.trim();
}

export function optionalInput(form: HTMLFormElement, name: string): string | undefined {
  const value = new FormData(form).get(name);
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();

  return trimmed || undefined;
}
