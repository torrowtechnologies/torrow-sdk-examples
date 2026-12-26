import {
  CheckInScheduleType,
  WorkloadPeriodStatus,
  type FreeCheckInSlot,
  type OrderResp,
  type ServiceItem,
  type WorkloadPeriod,
} from "@torrow/sdk-client";
import { describe, expect, it, vi } from "vitest";
import { BookingController, type BookingServicesClient } from "./booking-controller.js";

const service = { id: "service-1", name: "Test service" } as ServiceItem;
const slot = {
  from: new Date("2026-09-24T09:00:00.000Z"),
  to: new Date("2026-09-24T10:00:00.000Z"),
  status: "FreeTime",
} as FreeCheckInSlot;
const order = {
  order: { id: "case-1" },
  consumerSecurityToken: "guest-token",
} as OrderResp;

function createClient(
  options: {
    slots?: WorkloadPeriod[];
    loadError?: Error;
    bookError?: Error;
  } = {},
) {
  const get = options.loadError ? vi.fn().mockRejectedValue(options.loadError) : vi.fn().mockResolvedValue(service);
  const getCheckInSchedule = vi.fn().mockResolvedValue({
    checkInSchedule: options.slots ?? [slot],
  });
  const createOrder = options.bookError
    ? vi.fn().mockRejectedValue(options.bookError)
    : vi.fn().mockResolvedValue(order);
  const client = {
    services: { get, getCheckInSchedule, createOrder },
  } as unknown as BookingServicesClient;

  return { client, get, getCheckInSchedule, createOrder };
}

describe("BookingController", () => {
  it("loads a service and its slots for the next 14 days", async () => {
    const mock = createClient();
    const now = new Date("2026-09-23T08:00:00.000Z");
    const controller = new BookingController(mock.client, { now: () => now });

    await controller.load(" service-1 ");

    expect(controller.state).toMatchObject({ kind: "slots", serviceId: "service-1" });
    expect(mock.get).toHaveBeenCalledWith(
      "service-1",
      expect.objectContaining({
        includeChildItemStats: true,
        signal: expect.any(AbortSignal),
      }),
    );
    expect(mock.getCheckInSchedule).toHaveBeenCalledWith(
      "service-1",
      {
        timePeriod: {
          from: now,
          to: new Date("2026-10-07T08:00:00.000Z"),
        },
        take: 30,
        type: CheckInScheduleType.FreeTimeSlots,
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("represents an empty check-in schedule as a valid slots state", async () => {
    const controller = new BookingController(createClient({ slots: [] }).client);

    await controller.load("service-1");

    expect(controller.state).toMatchObject({ kind: "slots", slots: [] });
  });

  it("keeps only bookable periods with complete boundaries", async () => {
    const controller = new BookingController(
      createClient({
        slots: [
          slot,
          { ...slot, status: WorkloadPeriodStatus.NotWorkingTime },
          { from: slot.from, status: WorkloadPeriodStatus.FreeTime },
        ],
      }).client,
    );

    await controller.load("service-1");

    expect(controller.state).toMatchObject({ kind: "slots", slots: [slot] });
  });

  it("accepts a complete slot without a status in a FreeTimeSlots response", async () => {
    const slotWithoutStatus = { from: slot.from, to: slot.to };
    const controller = new BookingController(createClient({ slots: [slotWithoutStatus] }).client);

    await controller.load("service-1");

    expect(controller.state).toMatchObject({ kind: "slots", slots: [slotWithoutStatus] });
  });

  it("creates an order for the selected slot and exposes the guest URL", async () => {
    const mock = createClient();
    const controller = new BookingController(mock.client, {
      guestOrderBaseUrl: "https://widget.example/guest-order/",
    });
    await controller.load("service-1");

    await controller.book(slot);

    expect(mock.createOrder).toHaveBeenCalledWith(
      "service-1",
      expect.objectContaining({
        orderInfo: {
          timePeriod: { from: slot.from, to: slot.to },
        },
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(controller.state).toMatchObject({
      kind: "success",
      guestOrderHref: "https://widget.example/guest-order/?caseId=case-1&securityToken=guest-token",
    });
  });

  it("keeps load and booking failures retryable", async () => {
    const loadFailure = new Error("load failed");
    const loadController = new BookingController(createClient({ loadError: loadFailure }).client);
    await loadController.load("service-1");
    expect(loadController.state).toMatchObject({
      kind: "error",
      action: "load",
      error: loadFailure,
    });

    const bookFailure = new Error("booking failed");
    const bookingController = new BookingController(createClient({ bookError: bookFailure }).client);
    await bookingController.load("service-1");
    await bookingController.book(slot);
    expect(bookingController.state).toMatchObject({
      kind: "error",
      action: "book",
      error: bookFailure,
      selectedSlot: slot,
    });
  });
});
