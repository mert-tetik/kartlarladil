import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/native-capability-bridge", () => ({
  notifyNativeCapability: vi.fn(),
}));

import { findVitePocReadySurface, reportDocumentReadyMilestone, VitePocReadinessProbe } from "./readiness-probe";

describe("Vite startup readiness milestones", () => {
  beforeEach(() => {
    window.__foxiesDeckVitePocMilestones = [];
    window.__foxiesDeckNativeLandingReady = false;
    window.__foxiesDeckNativeLandingDataReady = false;
  });

  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("recognizes a painted landing as ready even when offline actions are disabled", () => {
    const dashboard = document.createElement("section");
    dashboard.setAttribute("data-mobile-landing-dashboard", "");
    const offlineButton = document.createElement("button");
    offlineButton.disabled = true;
    dashboard.append(offlineButton);
    document.body.append(dashboard);
    window.__foxiesDeckNativeLandingReady = true;
    vi.spyOn(dashboard, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 320, bottom: 640, width: 320, height: 640,
      toJSON: () => ({}),
    } as DOMRect);

    expect(offlineButton.disabled).toBe(true);
    expect(findVitePocReadySurface()?.surface).toBe("landing");
  });

  it("does not treat a hidden React route as ready", () => {
    const routeSurface = document.createElement("main");
    routeSurface.setAttribute("data-route-transition-surface", "");
    routeSurface.style.display = "none";
    document.body.append(routeSurface);
    vi.spyOn(routeSurface, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 320, bottom: 640, width: 320, height: 640,
      toJSON: () => ({}),
    } as DOMRect);

    expect(findVitePocReadySurface()).toBeNull();
  });

  it("records DOM readiness separately from React and landing readiness", () => {
    reportDocumentReadyMilestone();
    render(<VitePocReadinessProbe />);

    act(() => {
      window.__foxiesDeckNativeLandingReady = true;
      window.dispatchEvent(new Event("foxiesdeck:landing-dashboard-mounted"));
      window.__foxiesDeckNativeLandingDataReady = true;
      window.dispatchEvent(new Event("foxiesdeck:landing-local-data-ready"));
    });

    const names = window.__foxiesDeckVitePocMilestones?.map(({ name }) => name) ?? [];
    expect(names).toContain("dom_content_loaded");
    expect(names).toContain("react_dom_committed");
    expect(names).toContain("landing_dashboard_mounted");
    expect(names).toContain("landing_local_data_ready");
    expect(names.indexOf("dom_content_loaded")).toBeLessThan(names.indexOf("landing_dashboard_mounted"));
    expect(names.indexOf("landing_dashboard_mounted")).toBeLessThan(names.indexOf("landing_local_data_ready"));
    expect(names).not.toContain("screen_interactive");
  });

  it("captures landing readiness flags set before the probe subscribes", () => {
    window.__foxiesDeckNativeLandingReady = true;
    window.__foxiesDeckNativeLandingDataReady = true;

    render(<VitePocReadinessProbe />);

    const names = window.__foxiesDeckVitePocMilestones?.map(({ name }) => name) ?? [];
    expect(names).toContain("landing_dashboard_mounted");
    expect(names).toContain("landing_local_data_ready");
  });
});
