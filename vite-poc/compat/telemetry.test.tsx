import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnalyticsSessionTracker, TwaAnalyticsProvider } from "./telemetry";

const { authSessionMock, getTwaModeMock, sendTwaAnalyticsEventMock, trackAnalyticsEventMock } = vi.hoisted(() => ({
  authSessionMock: vi.fn(),
  getTwaModeMock: vi.fn(),
  sendTwaAnalyticsEventMock: vi.fn(),
  trackAnalyticsEventMock: vi.fn(),
}));

vi.mock("@/features/auth/auth-client", () => ({ useAuthSession: authSessionMock }));
vi.mock("@/features/install-app/twa-mode", () => ({ getTwaMode: getTwaModeMock }));
vi.mock("@/lib/twa-analytics", () => ({ sendTwaAnalyticsEvent: sendTwaAnalyticsEventMock }));
vi.mock("./analytics-events", () => ({ trackAnalyticsEvent: trackAnalyticsEventMock }));

describe("Vite global telemetry", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    authSessionMock.mockReturnValue({ user: { id: "test-user" }, isSessionReady: true });
    getTwaModeMock.mockReturnValue(true);
    sendTwaAnalyticsEventMock.mockReset();
    trackAnalyticsEventMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("records authenticated sessions through the versioned API without blocking UI", async () => {
    window.history.replaceState({}, "", "/?utm_campaign=launch");

    render(
      <MemoryRouter initialEntries={["/?utm_campaign=launch"]}>
        <AnalyticsSessionTracker />
      </MemoryRouter>,
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/mobile/v1/analytics/sessions",
      expect.objectContaining({ method: "POST", credentials: "same-origin" }),
    );
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual(
      expect.objectContaining({ action: "start", platform: "twa" }),
    );
    expect(trackAnalyticsEventMock).toHaveBeenCalledWith(
      "app_opened",
      expect.objectContaining({ platform: "twa", utm_campaign: "launch" }),
    );
  });

  it("keeps TWA app-open and screen-view events across local route changes", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <TwaAnalyticsProvider>
          <Link to="/learn">Learn</Link>
          <Routes>
            <Route path="/" element={<p>Landing</p>} />
            <Route path="/learn" element={<p>Learn page</p>} />
          </Routes>
        </TwaAnalyticsProvider>
      </MemoryRouter>,
    );

    await waitFor(() => expect(sendTwaAnalyticsEventMock).toHaveBeenCalledWith("fd_app_open"));
    expect(sendTwaAnalyticsEventMock).not.toHaveBeenCalledWith(
      "fd_screen_view",
      expect.anything(),
    );

    fireEvent.click(screen.getByRole("link", { name: "Learn" }));

    await screen.findByText("Learn page");
    await waitFor(() =>
      expect(sendTwaAnalyticsEventMock).toHaveBeenCalledWith("fd_screen_view", {
        params: { screen_name: "/learn" },
      }),
    );
  });

  it("does not create session records before auth session readiness", () => {
    authSessionMock.mockReturnValue({ user: null, isSessionReady: false });

    render(
      <MemoryRouter>
        <AnalyticsSessionTracker />
      </MemoryRouter>,
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(trackAnalyticsEventMock).not.toHaveBeenCalled();
  });
});
