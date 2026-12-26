import { TorrowClient } from "@torrow/sdk-client";
import type { FreeCheckInSlot, OrderResp } from "@torrow/sdk-client";
import { LitElement, css, html, nothing } from "lit";
import type { PropertyValues, TemplateResult } from "lit";
import { formatError } from "../shared.js";
import { BookingController, type BookingServicesClient, type BookingState } from "./booking-controller.js";

export interface TorrowOrderCreatedDetail {
  order: OrderResp;
  guestOrderHref: string | null;
}

export interface TorrowWidgetErrorDetail {
  action: "load" | "book";
  error: unknown;
}

export class TorrowBookingWidget extends LitElement {
  static properties = {
    serviceId: { type: String, attribute: "service-id" },
    apiBaseUrl: { type: String, attribute: "api-base-url" },
    state: { state: true },
  };

  static styles = css`
    :host {
      --_accent: var(--torrow-widget-accent, #0f766e);
      --_surface: var(--torrow-widget-surface, #fffdf9);
      --_text: var(--torrow-widget-text, #1c1917);
      --_border: var(--torrow-widget-border, #d6d3d1);
      --_radius: var(--torrow-widget-radius, 12px);
      display: block;
      color: var(--_text);
      font-family: var(--torrow-widget-font, system-ui, sans-serif);
      line-height: 1.45;
    }

    * {
      box-sizing: border-box;
    }

    .widget {
      display: grid;
      gap: 16px;
      padding: 20px;
      border: 1px solid var(--_border);
      border-radius: var(--_radius);
      background: var(--_surface);
      box-shadow: 0 12px 32px rgb(28 25 23 / 8%);
    }

    h2,
    p {
      margin: 0;
    }

    h2 {
      font-size: 1.25rem;
    }

    .muted {
      color: color-mix(in srgb, var(--_text) 65%, transparent);
    }

    .terms {
      margin: 0;
      color: color-mix(in srgb, var(--_text) 65%, transparent);
      font-size: 0.8em;
    }

    .terms a {
      color: inherit;
    }

    .error {
      color: #b91c1c;
      white-space: pre-wrap;
      word-break: break-word;
    }

    ul {
      display: grid;
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    button,
    a.button {
      display: inline-flex;
      width: 100%;
      justify-content: center;
      border: 0;
      border-radius: calc(var(--_radius) * 0.65);
      padding: 10px 14px;
      background: var(--_accent);
      color: #fff;
      cursor: pointer;
      font: inherit;
      text-decoration: none;
    }

    button:disabled {
      cursor: wait;
      opacity: 0.6;
    }

    .secondary {
      background: color-mix(in srgb, var(--_text) 82%, transparent);
    }

    [role="status"] {
      min-height: 1.45em;
    }
  `;

  declare serviceId: string;
  declare apiBaseUrl: string;
  declare private state: BookingState;

  private controller?: BookingController;
  private unsubscribe?: () => void;
  private lastError?: unknown;

  constructor() {
    super();
    this.serviceId = "";
    this.apiBaseUrl = window.location.origin;
    this.state = { kind: "idle" };
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.connectController();
  }

  disconnectedCallback(): void {
    this.disconnectController();
    super.disconnectedCallback();
  }

  protected updated(changed: PropertyValues<this>): void {
    if (changed.has("apiBaseUrl") && changed.get("apiBaseUrl") !== undefined) {
      this.connectController();

      return;
    }
    if (changed.has("serviceId") && changed.get("serviceId") !== undefined) {
      queueMicrotask(() => void this.controller?.load(this.serviceId));
    }
  }

  protected createClient(apiBaseUrl: string): BookingServicesClient {
    return new TorrowClient({
      baseUrl: apiBaseUrl,
      userAgent: "torrow-sdk-browser/booking-widget",
    });
  }

  protected render(): TemplateResult {
    // Ссылка на соглашение видна до записи: гость не регистрируется в Torrow, поэтому условия ему показывает виджет.
    return html`<section class="widget" aria-busy=${this.isBusy()}>
      ${this.renderState()}
      <p class="terms">
        Запись работает на сервисе Torrow:
        <a href="https://info.torrow.net/useragreement" target="_blank" rel="noopener">пользовательское соглашение</a>
      </p>
    </section>`;
  }

  private connectController(): void {
    this.disconnectController();
    this.controller = new BookingController(this.createClient(this.apiBaseUrl));
    this.unsubscribe = this.controller.subscribe((state) => {
      if (!(this.state.kind === "idle" && state.kind === "idle")) {
        this.state = state;
      }
      if (state.kind === "error" && state.error !== this.lastError) {
        this.lastError = state.error;
        this.dispatchEvent(
          new CustomEvent<TorrowWidgetErrorDetail>("torrow-error", {
            detail: { action: state.action, error: state.error },
            bubbles: true,
            composed: true,
          }),
        );
      }
      if (state.kind === "success") {
        this.dispatchEvent(
          new CustomEvent<TorrowOrderCreatedDetail>("torrow-order-created", {
            detail: { order: state.order, guestOrderHref: state.guestOrderHref },
            bubbles: true,
            composed: true,
          }),
        );
      }
    });
    void this.controller.load(this.serviceId);
  }

  private disconnectController(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.controller?.cancel();
    this.controller = undefined;
  }

  private isBusy(): string {
    return String(this.state.kind === "loading" || this.state.kind === "booking");
  }

  private renderState(): TemplateResult {
    switch (this.state.kind) {
      case "idle":
        return html`
          <h2>Онлайн-запись</h2>
          <p class="muted" role="status">Укажите обязательный атрибут <code>service-id</code>.</p>
        `;
      case "loading":
        return html`
          <h2>Онлайн-запись</h2>
          <p class="muted" role="status">Загружаем доступное время…</p>
        `;
      case "slots":
        return this.renderSlots(this.state.service.name ?? "Онлайн-запись", this.state.slots, false);
      case "booking":
        return this.renderSlots(this.state.service.name ?? "Онлайн-запись", this.state.slots, true);
      case "success":
        return html`
          <h2>Запись создана</h2>
          <p role="status">Заказ успешно оформлен.</p>
          ${
            this.state.guestOrderHref
              ? html`<a class="button" href=${this.state.guestOrderHref}>Открыть заказ и оплату</a>`
              : nothing
          }
          <button class="secondary" type="button" @click=${() => this.reload()}>Записаться ещё раз</button>
        `;
      case "error":
        return html`
          <h2>Не удалось продолжить</h2>
          <p class="error" role="alert">${formatError(this.state.error)}</p>
          <button type="button" @click=${() => void this.controller?.retry()}>Повторить</button>
        `;
    }
  }

  private renderSlots(name: string, slots: FreeCheckInSlot[], disabled: boolean): TemplateResult {
    return html`
      <h2>${name}</h2>
      ${
        slots.length === 0
          ? html`<p class="muted" role="status">Нет слотов в ближайшие 14 дней.</p>`
          : html`
              <p class="muted" role="status">Выберите подходящее время</p>
              <ul>
                ${slots.map(
                  (slot) =>
                    html`<li>
                      <button type="button" ?disabled=${disabled} @click=${() => void this.controller?.book(slot)}>
                        ${this.slotLabel(slot)}
                      </button>
                    </li>`,
                )}
              </ul>
            `
      }
    `;
  }

  private slotLabel(slot: FreeCheckInSlot): string {
    const begin = new Date(slot.from).toLocaleString();
    const end = new Date(slot.to).toLocaleString();

    return `${begin} → ${end}`;
  }

  private reload(): void {
    void this.controller?.load(this.serviceId);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "torrow-booking-widget": TorrowBookingWidget;
  }
}
