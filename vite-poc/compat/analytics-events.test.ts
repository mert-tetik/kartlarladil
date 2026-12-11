import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { trackAnalyticsEvent } from "./analytics-events";

describe("Vite mobile analytics events", () => {
  const sendBeacon = vi.fn();
  const fetchMock = vi.fn();

  beforeEach(() => {
    window.localStorage.clear();
    sendBeacon.mockReset();
    fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 202 }));
    Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: sendBeacon });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends events to the versioned mobile endpoint and deduplicates once-events", () => {
    sendBeacon.mockReturnValue(true);

    trackAnalyticsEvent("tutorial_completed", { source: "tutorial" }, { once: true });
    trackAnalyticsEvent("tutorial_completed", { source: "tutorial" }, { once: true });

    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(sendBeacon.mock.calls[0]?.[0]).toBe("/api/mobile/v1/analytics/events");
    expect(sendBeacon.mock.calls[0]?.[1]).toBeInstanceOf(Blob);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to a non-blocking, same-origin versioned fetch when beacon is unavailable", () => {
    sendBeacon.mockReturnValue(false);

    trackAnalyticsEvent("pricing_page_viewed");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/mobile/v1/analytics/events",
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
      }),
    );
  });
});
