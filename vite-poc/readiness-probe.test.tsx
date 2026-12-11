import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/native-capability-bridge", () => ({
  notifyNativeCapability: vi.fn(),
}));

import { reportDocumentReadyMilestone, VitePocReadinessProbe } from "./readiness-probe";

describe("Vite startup readiness milestones", () => {
  beforeEach(() => {
    window.__foxiesDeckVitePocMilestones = [];
    window.__foxiesDeckNativeLandingReady = false;
    window.__foxiesDeckNativeLandingDataReady = false;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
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
