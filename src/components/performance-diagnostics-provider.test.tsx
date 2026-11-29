import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PerformanceDiagnosticsProvider } from "@/components/performance-diagnostics-provider";

const mocks = vi.hoisted(() => ({
  auth: {
    user: null as { id: string } | null,
    isSessionReady: false,
  },
  getTwaMode: vi.fn(() => true),
  setNativePerformanceConsent: vi.fn(),
  readNativePerformanceDevice: vi.fn(() => ({
    manufacturer: "Google",
    model: "Pixel 7",
    android_release: "16",
    android_api_level: 36,
    app_version: "4.3.75 (189)",
    webview_package: "com.google.android.webview",
    webview_version: "140.0.7339.0",
  })),
  hashPerformanceOwner: vi.fn(async () => "a".repeat(64)),
  getNativePerformanceSnapshots: vi.fn(async () => []),
  acknowledgeNativePerformanceSnapshot: vi.fn(),
  enqueuePerformanceEvent: vi.fn(),
  flushPendingPerformanceEvents: vi.fn(async () => "sent" as const),
  createPerformanceDiagnosticEvent: vi.fn(),
  subscribeRouteTransition: vi.fn(() => () => undefined),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));

vi.mock("@/features/auth/auth-client", () => ({
  useAuthSession: () => mocks.auth,
}));

vi.mock("@/features/install-app/twa-mode", () => ({
  getTwaMode: mocks.getTwaMode,
}));

vi.mock("@/lib/performance-diagnostics", () => ({
  acknowledgeNativePerformanceSnapshot: mocks.acknowledgeNativePerformanceSnapshot,
  createPerformanceDiagnosticEvent: mocks.createPerformanceDiagnosticEvent,
  enqueuePerformanceEvent: mocks.enqueuePerformanceEvent,
  flushPendingPerformanceEvents: mocks.flushPendingPerformanceEvents,
  getNativePerformanceSnapshots: mocks.getNativePerformanceSnapshots,
  hashPerformanceOwner: mocks.hashPerformanceOwner,
  readNativePerformanceDevice: mocks.readNativePerformanceDevice,
  setNativePerformanceConsent: mocks.setNativePerformanceConsent,
}));

vi.mock("@/lib/route-transition", () => ({
  subscribeRouteTransition: mocks.subscribeRouteTransition,
}));

describe("PerformanceDiagnosticsProvider", () => {
  beforeEach(() => {
    mocks.auth.user = null;
    mocks.auth.isSessionReady = false;
    mocks.getTwaMode.mockClear().mockReturnValue(true);
    mocks.setNativePerformanceConsent.mockClear();
    mocks.readNativePerformanceDevice.mockClear();
    mocks.hashPerformanceOwner.mockClear();
    mocks.getNativePerformanceSnapshots.mockClear();
    mocks.acknowledgeNativePerformanceSnapshot.mockClear();
    mocks.enqueuePerformanceEvent.mockClear();
    mocks.flushPendingPerformanceEvents.mockClear();
    mocks.subscribeRouteTransition.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("keeps native snapshots while the browser session is still restoring", async () => {
    const view = render(<PerformanceDiagnosticsProvider />);

    await act(async () => {
      await Promise.resolve();
    });

    expect(mocks.setNativePerformanceConsent).not.toHaveBeenCalled();

    mocks.auth.user = { id: "user-1" };
    mocks.auth.isSessionReady = true;
    view.rerender(<PerformanceDiagnosticsProvider />);

    await waitFor(() => expect(mocks.setNativePerformanceConsent).toHaveBeenCalledWith(true, "a".repeat(64)));
    expect(mocks.getNativePerformanceSnapshots).toHaveBeenCalledOnce();
  });

  it("clears account-linked native snapshots after a confirmed TWA sign-out", async () => {
    mocks.auth.isSessionReady = true;
    const view = render(<PerformanceDiagnosticsProvider />);

    await waitFor(() => expect(mocks.setNativePerformanceConsent).toHaveBeenCalledWith(false));

    mocks.auth.user = { id: "user-1" };
    view.rerender(<PerformanceDiagnosticsProvider />);
    await waitFor(() => expect(mocks.setNativePerformanceConsent).toHaveBeenCalledWith(true, "a".repeat(64)));
  });
});
