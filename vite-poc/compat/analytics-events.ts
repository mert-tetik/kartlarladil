import type {
  AnalyticsEventName,
  AnalyticsEventProperties,
  TrackAnalyticsEventOptions,
} from "../../src/lib/analytics-events";

export type {
  AnalyticsEventName,
  AnalyticsEventProperties,
  AnalyticsPurchaseSource,
  TrackAnalyticsEventOptions,
} from "../../src/lib/analytics-events";

const ANALYTICS_ENDPOINT = "/api/mobile/v1/analytics/events";
const ANALYTICS_SENT_KEY = "foxiesdeck:analytics-events-sent";

function readSentEvents(): Set<string> {
  try {
    const raw = window.localStorage.getItem(ANALYTICS_SENT_KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch {
    return new Set();
  }
}

function markEventSent(key: string) {
  try {
    const sent = readSentEvents();
    sent.add(key);
    window.localStorage.setItem(ANALYTICS_SENT_KEY, JSON.stringify([...sent]));
  } catch {
    // Local storage is only a best-effort deduplication aid.
  }
}

/** Best-effort Vite-client analytics using the versioned mobile API contract. */
export function trackAnalyticsEvent(
  eventName: AnalyticsEventName,
  properties?: AnalyticsEventProperties,
  options: TrackAnalyticsEventOptions = {},
) {
  if (typeof window === "undefined") return;

  const dedupeKey = options.dedupeKey ? `${eventName}:${options.dedupeKey}` : eventName;
  if (options.once && readSentEvents().has(dedupeKey)) return;

  const payload = JSON.stringify({
    event_name: eventName,
    ...(properties ? { properties } : {}),
  });

  try {
    if (
      typeof navigator.sendBeacon === "function" &&
      navigator.sendBeacon(
        ANALYTICS_ENDPOINT,
        new Blob([payload], { type: "application/json" }),
      )
    ) {
      if (options.once) markEventSent(dedupeKey);
      return;
    }
  } catch {
    // Fall through to keepalive fetch; telemetry is never user-blocking.
  }

  void fetch(ANALYTICS_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: payload,
    credentials: "same-origin",
    keepalive: true,
  }).catch(() => undefined);

  if (options.once) markEventSent(dedupeKey);
}
