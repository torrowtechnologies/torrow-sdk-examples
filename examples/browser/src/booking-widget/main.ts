import { TorrowBookingWidget } from "./torrow-booking-widget.js";

if (!customElements.get("torrow-booking-widget")) {
  customElements.define("torrow-booking-widget", TorrowBookingWidget);
}

export { TorrowBookingWidget } from "./torrow-booking-widget.js";
export type { TorrowOrderCreatedDetail, TorrowWidgetErrorDetail } from "./torrow-booking-widget.js";
