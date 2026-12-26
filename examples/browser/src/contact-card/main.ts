/**
 * B5 — публичная карточка контакта по query `?id=`.
 * Только гостевой клиент `new TorrowClient()` (без Bearer / OTP).
 * Заметки: Pinned-связи у контакта (`links.list` + `PlacementKind.Pinned`) — не User (mind-map пользователя).
 * Спека: examples/browser/contact-card/SPEC.md
 */

// SVG брендов (мессенджеры / известные сайты); вместе с resolveCommunicationBrand.
import { brandIconUrl } from "@torrow/sdk-brand-assets";
import {
  CommunicationType,
  NoteType,
  PlacementKind,
  TorrowObjectType,
  TorrowSdkError,

  // Канонический tel/mailto/telegram.me/wa.me/… для Communication.
  communicationHref,

  // Id бренда для иконки (Telegram, WhatsApp, WebSite vk.com, …) или null.
  resolveCommunicationBrand,
  type Address,
  type Communication,
  type ContactItem,
  type ItemFeedback,
  type NoteView,
  TorrowClient,
} from "@torrow/sdk-client";
import { browserApiBaseUrl, formatError, requiredInput } from "../shared.js";

// Same-origin через Vite: прокси `/api` → Torrow (см. examples/browser/README.md).
const client = new TorrowClient({
  baseUrl: browserApiBaseUrl(),
  userAgent: "torrow-sdk-browser/contact-card",
});

const statusEl = document.querySelector<HTMLElement>("#status")!;
const errorPanel = document.querySelector<HTMLElement>("#error-panel")!;
const errorText = document.querySelector<HTMLElement>("#error-text")!;
const idForm = document.querySelector<HTMLFormElement>("#id-form")!;
const cardEl = document.querySelector<HTMLElement>("#card")!;
const headerBand = document.querySelector<HTMLElement>("#header-band")!;
const logoEl = document.querySelector<HTMLElement>("#logo")!;
const titleEl = document.querySelector<HTMLElement>("#title")!;
const descriptionEl = document.querySelector<HTMLElement>("#description")!;
const addressRow = document.querySelector<HTMLElement>("#address-row")!;
const ratingRow = document.querySelector<HTMLElement>("#rating-row")!;
const contactsBlock = document.querySelector<HTMLElement>("#contacts-block")!;
const communicationsEl = document.querySelector<HTMLElement>("#communications")!;
const ctaEl = document.querySelector<HTMLAnchorElement>("#cta")!;
const sectionsEl = document.querySelector<HTMLElement>("#sections")!;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function iconSvg(path: string): string {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
}

const ICONS = {
  pin: iconSvg('<path d="M12 21s7-5.2 7-11a7 7 0 1 0-14 0c0 5.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
  star: `<svg class="icon icon-star" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="m12 3.5 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8 6.8 19.5l1-5.8L3.6 9.6l5.8-.8L12 3.5z"/></svg>`,
  phone: iconSvg(
    '<path d="M6.5 4.5h3l1.5 4-2 1.5a12 12 0 0 0 5 5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 4.5 6.5a2 2 0 0 1 2-2z"/>',
  ),
  mail: iconSvg('<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>'),
  globe: iconSvg(
    '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.8 2.5 14.2 0 17M12 3.5c-2.5 2.8-2.5 14.2 0 17"/>',
  ),
  chat: iconSvg('<path d="M5 18.5 4 21l3-1.2A8.5 8.5 0 1 0 5 18.5z"/>'),
  chevron: `<svg class="chevron" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`,
};

/** company, иначе ФИО[, должность], иначе name / «Контакт». */
function contactTitle(contact: ContactItem): string {
  const company = contact.company?.trim();
  if (company) {
    return company;
  }
  const fio = [contact.lastName, contact.firstName, contact.middleName]
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p))
    .join(" ");
  const base = fio || contact.name?.trim() || "Контакт";
  const position = contact.position?.trim();

  return position ? `${base}, ${position}` : base;
}

function initialsFrom(title: string): string {
  const parts = title.split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }

  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

function isHexColor(value: string | null | undefined): value is string {
  return typeof value === "string" && /^#[0-9A-Fa-f]{6}$/.test(value.trim());
}

/** Адрес со строкой или координатами; минимальный `order`. `location` = [lon, lat]. */
function primaryAddress(contact: ContactItem): Address | undefined {
  const list = contact.addresses ?? [];
  const candidates = list.filter((a) => Boolean(a.addressString?.trim()) || (a.location?.length ?? 0) >= 2);
  if (candidates.length === 0) {
    return undefined;
  }

  return [...candidates].sort(
    (a, b) => (a.order ?? Number.POSITIVE_INFINITY) - (b.order ?? Number.POSITIVE_INFINITY),
  )[0];
}

function sortedCommunications(contact: ContactItem): Communication[] {
  return [...(contact.communications ?? [])].sort(
    (a, b) => (a.order ?? Number.POSITIVE_INFINITY) - (b.order ?? Number.POSITIVE_INFINITY),
  );
}

/** SVG бренда из @torrow/sdk-brand-assets, иначе общие stroke-иконки. */
function communicationIcon(comm: Communication): string {
  const brand = resolveCommunicationBrand(comm);
  if (brand) {
    // brandIconUrl через import.meta.url → Vite отдаёт хешированные ассеты (optimizeDeps.exclude).
    const src = brandIconUrl(brand);

    return `<img class="icon icon-brand" src="${escapeHtml(src)}" width="24" height="24" alt="" />`;
  }
  switch (comm.type) {
    case "Phone":
    case "Sms":
      return ICONS.phone;
    case "Email":
      return ICONS.mail;
    case "WebSite":
      return ICONS.globe;
    default:
      return ICONS.chat;
  }
}

function noteBodyRaw(data: unknown): string {
  if (typeof data === "string") {
    return data;
  }
  if (data == null) {
    return "";
  }
  try {
    return JSON.stringify(data, null, 2);
  } catch {
    return String(data);
  }
}

/** Снять теги → plain text (noteType Html / HTML в Text). */
function htmlToPlainText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");

  return (doc.body.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
}

function looksLikeHtml(value: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(value);
}

/**
 * Текст заметки: Html (и Text, похожий на HTML) → plain text из разметки.
 * Markdown → исходная разметка как текст, без Markdown-рендерера.
 * HTML заметки через innerHTML не вставлять.
 */
function noteDisplayText(note: NoteView): string {
  const raw = noteBodyRaw(note.data);
  if (!raw) {
    return "";
  }
  if (note.noteType === NoteType.Html || (note.noteType === NoteType.Text && looksLikeHtml(raw))) {
    return htmlToPlainText(raw);
  }

  return raw;
}

/** Яндекс map-widget: сначала [lon,lat], иначе geocode по addressString. */
function yandexMapEmbedHtml(address: Address): string | null {
  const loc = address.location;
  const hasCoords = loc != null && loc.length >= 2 && typeof loc[0] === "number" && typeof loc[1] === "number";
  const text = address.addressString?.trim();

  let widgetSrc: string | null = null;
  if (hasCoords) {
    const lon = loc![0]!;
    const lat = loc![1]!;
    widgetSrc = `https://yandex.ru/map-widget/v1/?lang=ru_RU&z=16&ll=${lon}%2C${lat}&pt=${lon}%2C${lat}`;
  } else if (text) {
    widgetSrc = `https://yandex.ru/map-widget/v1/?lang=ru_RU&z=16&text=${encodeURIComponent(text)}`;
  }

  if (!widgetSrc) {
    return null;
  }

  return `<iframe class="map-frame" title="Яндекс Карта" src="${escapeHtml(widgetSrc)}" loading="lazy" allowfullscreen></iframe>`;
}

function formatReviewDate(value: Date | string | null | undefined): string {
  if (!value) {
    return "";
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) {
    return "";
  }

  return d.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Оценка только ★ (без цифры), максимум 5. */
function renderReviewStars(score: number): string {
  const count = Math.max(0, Math.min(5, Math.round(score)));
  if (count === 0) {
    return "";
  }

  return `<span class="review-score" aria-label="${count} из 5">${"★".repeat(count)}</span>`;
}

function formatReviewCount(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return `${n} отзыв`;
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${n} отзыва`;
  }

  return `${n} отзывов`;
}

function formatRatingValue(rating: number): string {
  return rating.toLocaleString("ru-RU", {
    maximumFractionDigits: 1,
    minimumFractionDigits: Number.isInteger(rating) ? 0 : 1,
  });
}

/** Параметры URL: обязательный `id`, опциональный гостевой `securityToken` (не Bearer). */
function parseQuery(): { id?: string; securityToken?: string } {
  const params = new URLSearchParams(window.location.search);
  const id = params.get("id")?.trim() || undefined;
  const securityToken = params.get("securityToken")?.trim() || undefined;

  return { id, securityToken };
}

function setQuery(id: string, securityToken?: string): void {
  const q = new URLSearchParams();
  q.set("id", id);
  if (securityToken) {
    q.set("securityToken", securityToken);
  }
  const url = `${window.location.pathname}?${q.toString()}`;
  history.replaceState(null, "", url);
}

function showOnly(mode: "loading" | "error" | "card" | "form"): void {
  statusEl.hidden = mode !== "loading";
  if (mode === "loading") {
    statusEl.textContent = "Загрузка…";
  }
  errorPanel.hidden = mode !== "error" && mode !== "form";
  if (mode === "error") {
    errorText.hidden = false;
  } else {
    errorText.hidden = true;
    errorText.textContent = "";
  }
  cardEl.hidden = mode !== "card";
}

function bindAccordion(trigger: HTMLButtonElement, body: HTMLElement): void {
  trigger.addEventListener("click", () => {
    const open = trigger.getAttribute("aria-expanded") === "true";
    trigger.setAttribute("aria-expanded", open ? "false" : "true");
    body.hidden = open;
  });
}

function setAccordionOpen(wrap: HTMLElement, open: boolean): void {
  const trigger = wrap.querySelector<HTMLButtonElement>(".accordion-trigger");
  const body = wrap.querySelector<HTMLElement>(".accordion-body");
  if (!trigger || !body) {
    return;
  }
  trigger.setAttribute("aria-expanded", open ? "true" : "false");
  body.hidden = !open;
}

/**
 * Секция-аккордеон. По умолчанию развёрнута; для «Отзывы» — `expanded: false`.
 * Стабильный `id` для скролла из шапки (location-section / reviews-section).
 */
function createAccordion(title: string, bodyHtml: string, options?: { id?: string; expanded?: boolean }): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "accordion";
  if (options?.id) {
    wrap.id = options.id;
  }
  const expanded = options?.expanded !== false;
  const bodyId = `acc-${Math.random().toString(16).slice(2)}`;
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "accordion-trigger";
  trigger.setAttribute("aria-expanded", expanded ? "true" : "false");
  trigger.setAttribute("aria-controls", bodyId);
  trigger.innerHTML = `<span>${escapeHtml(title)}</span>${ICONS.chevron}`;
  const body = document.createElement("div");
  body.className = "accordion-body";
  body.id = bodyId;
  body.hidden = !expanded;
  body.innerHTML = bodyHtml;
  bindAccordion(trigger, body);
  wrap.append(trigger, body);

  return wrap;
}

function scrollToReviews(): void {
  const reviews = document.querySelector<HTMLElement>("#reviews-section");
  if (!reviews) {
    return;
  }
  setAccordionOpen(reviews, true);
  reviews.scrollIntoView({ behavior: "smooth", block: "start" });
}

function scrollToLocation(): void {
  const location = document.querySelector<HTMLElement>("#location-section");
  if (!location) {
    return;
  }
  setAccordionOpen(location, true);
  location.scrollIntoView({ behavior: "smooth", block: "start" });
}

function bindInfoRowLink(row: HTMLElement, onActivate: () => void): void {
  row.classList.add("is-link");
  row.setAttribute("role", "button");
  row.tabIndex = 0;
  row.onclick = () => onActivate();
  row.onkeydown = (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onActivate();
    }
  };
}

function clearInfoRowLink(row: HTMLElement): void {
  row.classList.remove("is-link");
  row.removeAttribute("role");
  row.removeAttribute("tabindex");
  row.onclick = null;
  row.onkeydown = null;
}

/** Формат: «N отзыв(а/ов), оценка X,Y». Кликабельно только если есть блок отзывов. */
function renderRatingRow(options: { rating?: number | null; reviewCount?: number; linkToReviews: boolean }): void {
  const { rating, reviewCount, linkToReviews } = options;
  const hasRating = rating != null;
  const hasCount = typeof reviewCount === "number" && reviewCount >= 0 && linkToReviews;
  if (!hasRating && !hasCount) {
    ratingRow.hidden = true;
    ratingRow.replaceChildren();
    clearInfoRowLink(ratingRow);

    return;
  }

  const bits: string[] = [];
  if (hasCount) {
    bits.push(formatReviewCount(reviewCount!));
  } else if (linkToReviews) {
    bits.push("Отзывы");
  }
  if (hasRating) {
    bits.push(`оценка ${formatRatingValue(rating!)}`);
  }

  ratingRow.hidden = false;
  ratingRow.innerHTML = `${ICONS.star}<span>${escapeHtml(bits.join(", "))}</span>`;
  if (linkToReviews) {
    bindInfoRowLink(ratingRow, scrollToReviews);
  } else {
    clearInfoRowLink(ratingRow);
  }
}

/** Шапка: цвет полосы, лого, title/description, адрес+рейтинг, коммуникации, CTA. */
function renderHeader(contact: ContactItem): void {
  const title = contactTitle(contact);
  titleEl.textContent = title;

  // profileProperties.color при #RRGGBB; иначе фон страницы.
  const color = contact.profileProperties?.color?.trim();
  headerBand.style.background = isHexColor(color) ? color : "var(--page)";

  logoEl.replaceChildren();
  const imageUrl = contact.image?.url?.trim();
  if (imageUrl) {
    const img = document.createElement("img");
    img.src = imageUrl;
    img.alt = "";
    logoEl.append(img);
  } else {
    logoEl.textContent = initialsFrom(title);
  }

  const description = contact.description?.trim();
  if (description) {
    descriptionEl.hidden = false;
    descriptionEl.textContent = description;
  } else {
    descriptionEl.hidden = true;
    descriptionEl.textContent = "";
  }

  const address = primaryAddress(contact);
  const addressString = address?.addressString?.trim();
  if (addressString) {
    addressRow.hidden = false;
    addressRow.innerHTML = `${ICONS.pin}<span>${escapeHtml(addressString)}</span>`;

    // Открывает аккордеон «Адрес» (секция может появиться позже в renderLocation).
    bindInfoRowLink(addressRow, scrollToLocation);
  } else {
    addressRow.hidden = true;
    addressRow.replaceChildren();
    clearInfoRowLink(addressRow);
  }

  // Предварительный рейтинг (без счётчика/ссылки — обновится в renderReviews).
  if (contact.rating?.value != null) {
    renderRatingRow({
      rating: contact.rating.value,
      linkToReviews: false,
    });
  } else {
    ratingRow.hidden = true;
    ratingRow.replaceChildren();
    clearInfoRowLink(ratingRow);
  }

  const comms = sortedCommunications(contact);
  communicationsEl.replaceChildren();
  if (comms.length === 0) {
    contactsBlock.hidden = true;
  } else {
    contactsBlock.hidden = false;
    for (const comm of comms) {
      const value = comm.value?.trim();
      if (!value) {
        continue;
      }
      const row = document.createElement("div");
      row.className = "info-row";

      // Ссылка из SDK; SVG бренда для известных мессенджеров/сайтов.
      const href = communicationHref(comm);
      const external = href != null && /^https?:\/\//i.test(href);
      const label = href
        ? `<a href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${escapeHtml(value)}</a>`
        : `<span>${escapeHtml(value)}</span>`;
      row.innerHTML = `${communicationIcon(comm)}${label}`;
      communicationsEl.append(row);
    }
    if (communicationsEl.childElementCount === 0) {
      contactsBlock.hidden = true;
    }
  }

  // Кнопка «Позвонить» = первый Phone с рабочим tel:.
  const phone = comms.find((c) => c.type === CommunicationType.Phone && (c.valueForSearch || c.value)?.trim());
  if (phone) {
    const href = communicationHref(phone);
    if (href) {
      ctaEl.hidden = false;
      ctaEl.href = href;
      ctaEl.textContent = "Позвонить";
    } else {
      ctaEl.hidden = true;
    }
  } else {
    ctaEl.hidden = true;
  }
}

/** Аккордеон «Адрес» — по умолчанию развёрнут. */
function renderLocation(contact: ContactItem): void {
  const address = primaryAddress(contact);
  if (!address) {
    return;
  }
  const parts: string[] = [];
  const text = address.addressString?.trim();
  if (text) {
    parts.push(`<p class="loc-text">${escapeHtml(text)}</p>`);
  }
  const mapHtml = yandexMapEmbedHtml(address);
  if (mapHtml) {
    parts.push(mapHtml);
  }
  if (parts.length === 0) {
    return;
  }
  sectionsEl.append(
    createAccordion("Адрес", parts.join(""), {
      id: "location-section",
    }),
  );
}

function isLikelyImageFile(fileName?: string | null, url?: string | null): boolean {
  const name = (fileName || "").toLowerCase();
  if (/\.(png|jpe?g|gif|webp|bmp|svg)(\?|$)/i.test(name)) {
    return true;
  }
  const path = (url || "").split("?")[0]?.toLowerCase() ?? "";

  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(path);
}

/** Уникальные URL картинок из note.image / file / files. */
function noteImageUrls(note: NoteView): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const push = (url?: string | null, fileName?: string | null, force = false) => {
    const u = url?.trim();
    if (!u || seen.has(u)) {
      return;
    }
    if (!force && fileName && !isLikelyImageFile(fileName, u)) {
      return;
    }
    if (!force && !fileName && !isLikelyImageFile(null, u)) {
      return;
    }
    seen.add(u);
    urls.push(u);
  };

  // SDK нормализует серверные Photo в Text; изображения определяем по вложениям, без скрытого формата.
  push(note.image?.url, note.image?.fileName, true);
  push(note.file?.url, note.file?.fileName);
  for (const f of note.files ?? []) {
    push(f.url, f.fileName);
  }

  return urls;
}

function cssUrl(url: string): string {
  return url.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function notePhotosHtml(urls: string[]): string {
  if (urls.length === 0) {
    return "";
  }
  const slides = urls
    .map(
      (url) =>
        `<div class="photo-slide" style="background-image:url('${cssUrl(url)}')" role="img" aria-label="Фото"></div>`,
    )
    .join("");

  return `<div class="photo-carousel">${slides}</div>`;
}

/** По одному аккордеону на pinned-заметку — по умолчанию развёрнуты. */
function renderNotes(notes: NoteView[]): void {
  for (const note of notes) {
    const name = note.name?.trim() || "Заметка";
    const body = noteDisplayText(note);
    const photos = notePhotosHtml(noteImageUrls(note));
    const textHtml = body
      ? `<p class="note-body">${escapeHtml(body)}</p>`
      : photos
        ? ""
        : `<p class="empty">Нет содержимого</p>`;
    sectionsEl.append(createAccordion(name, `${photos}${textHtml}`));
  }
}

/**
 * Аккордеон отзывов (свёрнут по умолчанию) + обновление строки рейтинга (счётчик/ссылка).
 * Вызывать только после успешного listFeedbacks; при ошибке блок не показывать.
 */
function renderReviews(feedbacks: ItemFeedback[], contact: ContactItem): void {
  const count = feedbacks.length;
  const rating = contact.rating?.value;

  renderRatingRow({
    rating,
    reviewCount: count,
    linkToReviews: true,
  });

  const title = count > 0 ? `Отзывы (${count})` : "Отзывы";

  if (count === 0) {
    sectionsEl.append(
      createAccordion(title, `<p class="empty">Пока нет отзывов</p>`, {
        id: "reviews-section",
        expanded: false,
      }),
    );

    return;
  }

  const rows = feedbacks
    .map((item) => {
      const score = item.score;
      const author = item.feedback?.author?.name?.trim() || "Без имени";
      const date = formatReviewDate(item.feedback?.createDate);
      const text = (item.feedback?.text || item.feedback?.header || "").trim();
      const meta = [
        score != null ? renderReviewStars(score) : "",
        `<span>${escapeHtml(author)}</span>`,
        date ? `<span>${escapeHtml(date)}</span>` : "",
      ]
        .filter(Boolean)
        .join("");

      return `<article class="review"><div class="review-meta">${meta}</div>${
        text ? `<p class="review-text">${escapeHtml(text)}</p>` : ""
      }</article>`;
    })
    .join("");

  sectionsEl.append(createAccordion(title, rows, { id: "reviews-section", expanded: false }));
}

function fillIdForm(id?: string, securityToken?: string): void {
  const idInput = idForm.elements.namedItem("id");
  const tokenInput = idForm.elements.namedItem("securityToken");
  if (idInput instanceof HTMLInputElement) {
    idInput.value = id ?? "";
  }
  if (tokenInput instanceof HTMLInputElement) {
    tokenInput.value = securityToken ?? "";
  }
}

function showError(error: unknown, id?: string, securityToken?: string): void {
  showOnly("error");
  errorText.hidden = false;
  errorText.textContent = error instanceof TorrowSdkError ? error.message : formatError(error);
  fillIdForm(id, securityToken);
}

function showForm(id?: string, securityToken?: string): void {
  showOnly("form");
  fillIdForm(id, securityToken);
}

/**
 * Загрузка:
 * 1) contacts.get — жёсткая ошибка → сообщение + форма id
 * 2) pinned-заметки + listFeedbacks параллельно (allSettled) — мягкий сбой → секцию не показывать
 */
async function loadContact(id: string, securityToken?: string): Promise<void> {
  showOnly("loading");
  sectionsEl.replaceChildren();

  let contact: ContactItem;
  try {
    // Гостевой token только в опциях вызова — не в TorrowClientConfig / Bearer.
    contact = await client.contacts.get(id, {
      securityToken: securityToken ?? undefined,
    });
  } catch (error) {
    showError(error, id, securityToken);

    return;
  }

  showOnly("card");
  renderHeader(contact);
  renderLocation(contact);

  // Только Pinned-заметки у контакта — не User-список (mind-map пользователя).
  const [notesResult, feedbacksResult] = await Promise.allSettled([
    client.links.list(TorrowObjectType.Note, { kind: PlacementKind.Pinned, parentId: id, take: 50 }),
    client.feedback.listFeedbacks(id, { take: 20 }),
  ]);

  // При ошибке или пустом списке заметки не показываем (без пустого аккордеона).
  if (notesResult.status === "fulfilled" && notesResult.value.length > 0) {
    renderNotes(notesResult.value);
  }

  // Весь блок отзывов скрыть, если listFeedbacks упал (напр. FEEDBACK_IS_NOT_ALLOWED).
  if (feedbacksResult.status === "fulfilled") {
    renderReviews(feedbacksResult.value, contact);
  }
}

idForm.addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    const id = requiredInput(idForm, "id");
    const tokenField = idForm.elements.namedItem("securityToken");
    const securityToken = tokenField instanceof HTMLInputElement ? tokenField.value.trim() || undefined : undefined;
    setQuery(id, securityToken);
    void loadContact(id, securityToken);
  } catch (error) {
    showError(error);
  }
});

// Старт: есть ?id= → загрузка; иначе форма id.
const initial = parseQuery();
if (initial.id) {
  fillIdForm(initial.id, initial.securityToken);
  void loadContact(initial.id, initial.securityToken);
} else {
  showForm();
}
