import type { OrderResp, ServiceItem, WorkloadPeriod } from "@torrow/sdk-client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { BookingServicesClient } from "./booking-controller.js";
import {
  TorrowBookingWidget,
  type TorrowOrderCreatedDetail,
  type TorrowWidgetErrorDetail,
} from "./torrow-booking-widget.js";

const service = { id: "service-1", name: "Test service" } as ServiceItem;
const slot = {
  from: new Date("2026-09-24T09:00:00.000Z"),
  to: new Date("2026-09-24T10:00:00.000Z"),
  status: "FreeTime",
} as WorkloadPeriod;
const order = {
  order: { id: "case-1" },
  consumerSecurityToken: "guest-token",
} as OrderResp;

let testClient: BookingServicesClient;

class TestBookingWidget extends TorrowBookingWidget {
  protected override createClient(): BookingServicesClient {
    return testClient;
  }
}

beforeAll(() => {
  if (!customElements.get("test-torrow-booking-widget")) {
    customElements.define("test-torrow-booking-widget", TestBookingWidget);
  }
});

afterEach(() => {
  document.body.replaceChildren();
});

function mockClient(options: { slots?: WorkloadPeriod[]; error?: Error } = {}) {
  const get = options.error ? vi.fn().mockRejectedValue(options.error) : vi.fn().mockResolvedValue(service);
  const getCheckInSchedule = vi.fn().mockResolvedValue({
    checkInSchedule: options.slots ?? [slot],
  });
  const createOrder = vi.fn().mockResolvedValue(order);
  testClient = {
    services: { get, getCheckInSchedule, createOrder },
  } as unknown as BookingServicesClient;

  return { get, createOrder };
}

async function renderWidget(serviceId?: string): Promise<TestBookingWidget> {
  const element = document.createElement("test-torrow-booking-widget") as TestBookingWidget;
  if (serviceId) {
    element.setAttribute("service-id", serviceId);
  }
  document.body.append(element);
  await element.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await element.updateComplete;

  return element;
}

describe("torrow-booking-widget", () => {
  it("renders into shadow DOM and explains the required service-id", async () => {
    mockClient();
    const element = await renderWidget();

    expect(element.shadowRoot).not.toBeNull();
    expect(element.children).toHaveLength(0);
    expect(element.shadowRoot?.textContent).toContain("service-id");
  });

  it("loads slots when service-id changes and can be started again", async () => {
    const mock = mockClient();
    const element = await renderWidget("service-1");

    expect(element.shadowRoot?.textContent).toContain("Test service");
    expect(element.shadowRoot?.querySelectorAll("li")).toHaveLength(1);

    element.setAttribute("service-id", "service-2");
    await element.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mock.get).toHaveBeenLastCalledWith(
      "service-2",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("dispatches composed success and error events", async () => {
    const successMock = mockClient();
    const element = await renderWidget("service-1");
    let successDetail: TorrowOrderCreatedDetail | undefined;
    element.addEventListener("torrow-order-created", (event) => {
      successDetail = (event as CustomEvent<TorrowOrderCreatedDetail>).detail;
      expect(event.composed).toBe(true);
    });

    element.shadowRoot?.querySelector<HTMLButtonElement>("li button")?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await element.updateComplete;
    expect(successMock.createOrder).toHaveBeenCalledOnce();
    expect(successDetail?.order).toBe(order);

    const failure = new Error("load failed");
    mockClient({ error: failure });
    let errorDetail: TorrowWidgetErrorDetail | undefined;
    const failedElement = document.createElement("test-torrow-booking-widget") as TestBookingWidget;
    failedElement.addEventListener("torrow-error", (event) => {
      errorDetail = (event as CustomEvent<TorrowWidgetErrorDetail>).detail;
      expect(event.composed).toBe(true);
    });
    failedElement.setAttribute("service-id", "broken-service");
    document.body.append(failedElement);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await failedElement.updateComplete;
    expect(errorDetail).toEqual({ action: "load", error: failure });
  });
});
