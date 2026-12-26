/**
 * B2 — guest order status / paymentUrl via securityToken (no Bearer).
 */
import type { CaseItem } from "@torrow/sdk-client";
import { getTicketPaymentUrl, getTicketPaymentUrlRaw, TorrowClient } from "@torrow/sdk-client";
import { browserApiBaseUrl, createLogger, formatError, optionalInput, requiredInput } from "../shared.js";

const logEl = document.querySelector<HTMLElement>("#log")!;
const log = createLogger(logEl);
const form = document.querySelector<HTMLFormElement>("#guest-form")!;
const payLink = document.querySelector<HTMLElement>("#pay-link")!;
const payAnchor = document.querySelector<HTMLAnchorElement>("#pay-anchor")!;

const client = new TorrowClient({
  baseUrl: browserApiBaseUrl(),
  userAgent: "torrow-sdk-browser/guest-order",
});

const params = new URLSearchParams(window.location.search);
for (const name of ["caseId", "securityToken", "caseParticipantId"] as const) {
  const value = params.get(name);
  if (value) {
    const input = form.elements.namedItem(name);
    if (input instanceof HTMLInputElement) {
      input.value = value;
    }
  }
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function loadCaseWithPayment(options: {
  caseId: string;
  securityToken: string;
  caseParticipantId?: string;
}): Promise<CaseItem> {
  // Билет принадлежит участнику-потребителю, и сервер кладёт его в personalInfo.ticketResource только тому,
  // кто читает заказ как этот участник. У гостя нет Bearer-сессии, поэтому участие подтверждает securityToken
  // (OrderResp.consumerSecurityToken) и при необходимости caseParticipantId — без них билета в ответе не будет.
  // Владелец услуги идёт другим путём: cases.getConsumerTicket (caseparticipants), токен ему не нужен.
  const query = {
    securityToken: options.securityToken,
    caseParticipantId: options.caseParticipantId ?? null,
  };

  let caseItem = await client.cases.get(options.caseId, query);
  let url = getTicketPaymentUrl(caseItem);
  if (url) {
    return caseItem;
  }

  // Ссылка на оплату появляется у заказа не сразу: коротко опрашиваем заказ, пока её нет.
  for (let attempt = 1; attempt <= 4; attempt++) {
    log(`paymentUrl empty — poll get #${attempt}`);
    await sleep(800 * attempt);
    caseItem = await client.cases.get(options.caseId, query);
    url = getTicketPaymentUrl(caseItem);
    if (url) {
      return caseItem;
    }
  }

  return caseItem;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  payLink.hidden = true;
  void (async () => {
    try {
      const caseId = requiredInput(form, "caseId");
      const securityToken = requiredInput(form, "securityToken");
      const caseParticipantId = optionalInput(form, "caseParticipantId");
      log("cases.get (guest)…");
      const caseItem = await loadCaseWithPayment({ caseId, securityToken, caseParticipantId });
      const raw = getTicketPaymentUrlRaw(caseItem);
      const paymentUrl = getTicketPaymentUrl(caseItem);
      const ticket = caseItem.personalInfo?.ticketResource?.ticketProperties;
      log(
        JSON.stringify(
          {
            name: caseItem.name ?? null,
            ticketState: ticket?.state ?? null,
            paymentExpirationDate: ticket?.paymentExpirationDate ?? null,
            paymentUrlRawChars: raw?.length ?? 0,
            paymentUrl,
          },
          null,
          2,
        ),
      );
      if (paymentUrl) {
        payAnchor.href = paymentUrl;
        payLink.hidden = false;
      }
    } catch (error) {
      log(formatError(error));
    }
  })();
});
