import {
  CheckInScheduleType,
  AvailabilityTime,
  getFreeCheckInSlots,
  type FreeCheckInSlot,
  type CreateOrderReq,
  type GetCheckInScheduleReq,
  type GetCheckInScheduleResp,
  type OrderResp,
  type ServiceItem,
} from "@torrow/sdk-client";

export interface BookingServicesClient {
  services: {
    get(serviceId: string, options?: { includeChildItemStats?: boolean; signal?: AbortSignal }): Promise<ServiceItem>;
    getCheckInSchedule(
      serviceId: string,
      body: GetCheckInScheduleReq,
      options?: { signal?: AbortSignal },
    ): Promise<GetCheckInScheduleResp>;
    createOrder(serviceId: string, body: CreateOrderReq, options?: { signal?: AbortSignal }): Promise<OrderResp>;
  };
}

export type BookingState =
  | { kind: "idle" }
  | { kind: "loading"; serviceId: string }
  | { kind: "slots"; serviceId: string; service: ServiceItem; slots: FreeCheckInSlot[] }
  | {
      kind: "booking";
      serviceId: string;
      service: ServiceItem;
      slots: FreeCheckInSlot[];
      selectedSlot: FreeCheckInSlot;
    }
  | {
      kind: "success";
      serviceId: string;
      service: ServiceItem;
      order: OrderResp;
      guestOrderHref: string | null;
    }
  | {
      kind: "error";
      serviceId: string;
      action: "load" | "book";
      error: unknown;
      service?: ServiceItem;
      slots?: FreeCheckInSlot[];
      selectedSlot?: FreeCheckInSlot;
    };

export type BookingStateListener = (state: BookingState) => void;

export interface BookingControllerOptions {
  now?: () => Date;
  guestOrderBaseUrl?: string;
}

export function guestOrderHref(order: OrderResp, baseUrl = "/guest-order/"): string | null {
  const caseId = order.order?.id;
  const token = order.consumerSecurityToken;
  if (!caseId || !token) {
    return null;
  }

  const url = new URL(baseUrl, window.location.href);
  url.searchParams.set("caseId", caseId);
  url.searchParams.set("securityToken", token);
  const participantId = order.order?.personalInfo?.caseParticipant?.id;
  if (participantId) {
    url.searchParams.set("caseParticipantId", participantId);
  }

  return url.href;
}

function createOrderBody(slot: FreeCheckInSlot): CreateOrderReq {
  return {
    checkInProperties: [
      {
        availabilityTime: AvailabilityTime.Free,
        comment: "SDK browser booking-widget",
      },
    ],
    orderInfo: {
      timePeriod: { from: slot.from, to: slot.to },
    },
  };
}

export class BookingController {
  private currentState: BookingState = { kind: "idle" };
  private readonly listeners = new Set<BookingStateListener>();
  private operation?: AbortController;
  private readonly now: () => Date;
  private readonly guestOrderBaseUrl: string;

  constructor(
    private readonly client: BookingServicesClient,
    options: BookingControllerOptions = {},
  ) {
    this.now = options.now ?? (() => new Date());
    this.guestOrderBaseUrl = options.guestOrderBaseUrl ?? "/guest-order/";
  }

  get state(): BookingState {
    return this.currentState;
  }

  subscribe(listener: BookingStateListener): () => void {
    this.listeners.add(listener);
    listener(this.currentState);

    return () => this.listeners.delete(listener);
  }

  async load(serviceId: string): Promise<void> {
    const normalizedId = serviceId.trim();
    if (!normalizedId) {
      this.cancel();
      this.setState({ kind: "idle" });

      return;
    }

    const operation = this.startOperation();
    this.setState({ kind: "loading", serviceId: normalizedId });

    try {
      const service = await this.client.services.get(normalizedId, {
        includeChildItemStats: true,
        signal: operation.signal,
      });
      const from = this.now();
      const to = new Date(from.getTime() + 14 * 24 * 60 * 60 * 1000);
      const schedule = await this.client.services.getCheckInSchedule(
        normalizedId,
        {
          timePeriod: { from, to },
          take: 30,
          type: CheckInScheduleType.FreeTimeSlots,
        },
        { signal: operation.signal },
      );
      if (this.operation === operation) {
        const slots = getFreeCheckInSlots(schedule);
        this.setState({ kind: "slots", serviceId: normalizedId, service, slots });
      }
    } catch (error) {
      if (this.operation === operation && !operation.signal.aborted) {
        this.setState({ kind: "error", serviceId: normalizedId, action: "load", error });
      }
    }
  }

  async book(slot: FreeCheckInSlot): Promise<void> {
    const previous = this.currentState;
    if (previous.kind !== "slots") {
      return;
    }

    const operation = this.startOperation();
    this.setState({
      kind: "booking",
      serviceId: previous.serviceId,
      service: previous.service,
      slots: previous.slots,
      selectedSlot: slot,
    });

    try {
      const order = await this.client.services.createOrder(previous.serviceId, createOrderBody(slot), {
        signal: operation.signal,
      });
      if (this.operation === operation) {
        this.setState({
          kind: "success",
          serviceId: previous.serviceId,
          service: previous.service,
          order,
          guestOrderHref: guestOrderHref(order, this.guestOrderBaseUrl),
        });
      }
    } catch (error) {
      if (this.operation === operation && !operation.signal.aborted) {
        this.setState({
          kind: "error",
          serviceId: previous.serviceId,
          action: "book",
          error,
          service: previous.service,
          slots: previous.slots,
          selectedSlot: slot,
        });
      }
    }
  }

  retry(): Promise<void> {
    const state = this.currentState;
    if (state.kind !== "error") {
      return Promise.resolve();
    }
    if (state.action === "book" && state.service && state.slots && state.selectedSlot) {
      this.setState({
        kind: "slots",
        serviceId: state.serviceId,
        service: state.service,
        slots: state.slots,
      });

      return this.book(state.selectedSlot);
    }

    return this.load(state.serviceId);
  }

  cancel(): void {
    this.operation?.abort();
    this.operation = undefined;
  }

  private startOperation(): AbortController {
    this.cancel();
    const operation = new AbortController();
    this.operation = operation;

    return operation;
  }

  private setState(state: BookingState): void {
    this.currentState = state;
    for (const listener of this.listeners) {
      listener(state);
    }
  }
}
