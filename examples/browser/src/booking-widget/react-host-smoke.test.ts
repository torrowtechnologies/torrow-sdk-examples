import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import "./main.js";
import { TorrowBookingWidget } from "./torrow-booking-widget.js";

afterEach(() => {
  document.body.replaceChildren();
});

describe("React host smoke", () => {
  it("mounts the standards-based widget without a React adapter", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);

    flushSync(() => {
      root.render(
        createElement("torrow-booking-widget", {
          "api-base-url": "https://api.example.test",
        }),
      );
    });

    const widget = host.querySelector("torrow-booking-widget");
    expect(widget).toBeInstanceOf(TorrowBookingWidget);
    expect(widget?.getAttribute("api-base-url")).toBe("https://api.example.test");
    root.unmount();
  });
});
