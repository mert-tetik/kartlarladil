import { useEffect, useLayoutEffect } from "react";
import { hasPersistedSupabaseAuth } from "./auth-session-storage";

declare global {
  interface Window {
    __foxiesDeckVitePocMilestones?: Array<{ name: string; javascriptElapsedMs: number }>;
    __foxiesDeckVitePocReport?: (name: string) => void;
    __foxiesDeckVitePocReactProfiles?: Array<{
      id: string;
      phase: string;
      actualDuration: number;
      baseDuration: number;
      startTime: number;
      commitTime: number;
    }>;
    __foxiesDeckNativeLandingReady?: boolean;
  }
}

const JAVASCRIPT_BOOT_AT = performance.now();
const IS_DIAGNOSTIC_PROFILE = new URLSearchParams(window.location.search).get("__poc_profile") === "1";
let firstContentfulPaintReported = false;
let diagnosticsReported = false;
const observedLongTasks: Array<{ startTime: number; duration: number }> = [];

if (IS_DIAGNOSTIC_PROFILE && typeof PerformanceObserver !== "undefined") {
  try {
    const longTaskObserver = new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) {
        observedLongTasks.push({ startTime: entry.startTime, duration: entry.duration });
      }
    });
    longTaskObserver.observe({ type: "longtask", buffered: true });
  } catch {
    // The DevTools main-thread trace still provides task-level evidence when Long Tasks is unsupported.
  }
}

if (typeof PerformanceObserver !== "undefined") {
  try {
    const paintObserver = new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) {
        if (entry.name !== "first-contentful-paint" || firstContentfulPaintReported) continue;
        firstContentfulPaintReported = true;
        reportPocMilestone("first_contentful_paint");
        paintObserver.disconnect();
      }
    });
    paintObserver.observe({ type: "paint", buffered: true });
  } catch {
    // The browser's navigation timing remains available if Paint Timing is unsupported.
  }
}

export function reportPocMilestone(name: string) {
  const javascriptElapsedMs = Math.max(0, Math.round(performance.now() - JAVASCRIPT_BOOT_AT));
  if (IS_DIAGNOSTIC_PROFILE) {
    const markerName = `foxies:${name}`;
    performance.mark(markerName);
    if (typeof console.timeStamp === "function") console.timeStamp(markerName);
  }
  window.__foxiesDeckVitePocMilestones ??= [];
  window.__foxiesDeckVitePocMilestones.push({ name, javascriptElapsedMs });
  window.__foxiesDeckVitePocReport = reportPocMilestone;

  const nativeLoadingBridge = (window as unknown as {
    FoxiesDeckNativeLoading?: { reportVitePocMilestone?: (stage: string, elapsedMs: number) => void };
  }).FoxiesDeckNativeLoading;
  const bridge = nativeLoadingBridge?.reportVitePocMilestone;
  if (!bridge) return;

  try {
    bridge.call(nativeLoadingBridge, name, javascriptElapsedMs);
  } catch {
    // The probe is optional in a regular browser and must not affect rendering.
  }

  if (IS_DIAGNOSTIC_PROFILE && name === "screen_interactive" && !diagnosticsReported) {
    diagnosticsReported = true;
    reportVitePocDiagnostics();
  }
}

function reportVitePocDiagnostics() {
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
  const paints = performance.getEntriesByType("paint");
  const profileWindow = window as Window & {
    __foxiesDeckVitePocReactProfiles?: Window["__foxiesDeckVitePocReactProfiles"];
    FoxiesDeckNativeLoading?: { reportVitePocDiagnostics?: (payload: string) => void };
  };
  const toPath = (resourceName: string) => {
    try {
      return new URL(resourceName, location.href).pathname;
    } catch {
      return "[redacted]";
    }
  };
  const payload = {
    navigation: navigation ? {
      responseStart: navigation.responseStart,
      responseEnd: navigation.responseEnd,
      domInteractive: navigation.domInteractive,
      domContentLoaded: navigation.domContentLoadedEventEnd,
      loadEventEnd: navigation.loadEventEnd,
    } : null,
    paint: {
      firstPaint: paints.find((entry) => entry.name === "first-paint")?.startTime ?? null,
      firstContentfulPaint: paints.find((entry) => entry.name === "first-contentful-paint")?.startTime ?? null,
    },
    resources: resources.slice(0, 40).map((entry) => ({
      path: toPath(entry.name),
      duration: entry.duration,
      transferSize: entry.transferSize,
      encodedBodySize: entry.encodedBodySize,
      decodedBodySize: entry.decodedBodySize,
      initiatorType: entry.initiatorType,
    })),
    longTasks: observedLongTasks.slice(0, 30),
    reactProfiles: (profileWindow.__foxiesDeckVitePocReactProfiles ?? []).slice(0, 40),
  };

  try {
    profileWindow.FoxiesDeckNativeLoading?.reportVitePocDiagnostics?.(JSON.stringify(payload));
  } catch {
    // Profiling data is optional and must never affect startup readiness.
  }
}

export function recordVitePocReactProfile(
  id: string,
  phase: string,
  actualDuration: number,
  baseDuration: number,
  startTime: number,
  commitTime: number,
) {
  if (!IS_DIAGNOSTIC_PROFILE) return;
  const record = { id, phase, actualDuration, baseDuration, startTime, commitTime };
  window.__foxiesDeckVitePocReactProfiles ??= [];
  window.__foxiesDeckVitePocReactProfiles.push(record);
  performance.mark(`foxies:react:${id}:${phase}`);
}

export function VitePocReadinessProbe() {
  useLayoutEffect(() => {
    reportPocMilestone("react_dom_committed");
  }, []);

  useEffect(() => {
    reportPocMilestone("react_interactive");

    let disposed = false;
    let firstDrawReported = false;
    let interactiveReported = false;
    let firstFrame = 0;
    let secondFrame = 0;
    let retryTimer = 0;
    let observer: MutationObserver;

    const isPainted = (element: HTMLElement) => {
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= window.innerHeight) return false;

      for (let current: HTMLElement | null = element; current; current = current.parentElement) {
        const style = getComputedStyle(current);
        if (
          style.display === "none" ||
          style.visibility === "hidden" ||
          style.contentVisibility === "hidden" ||
          Number.parseFloat(style.opacity || "1") <= 0.01 ||
          current.getAttribute("aria-hidden") === "true" ||
          current.hasAttribute("inert")
        ) return false;
      }

      return true;
    };

    const findInteractiveTarget = () => {
      const gateway = document.querySelector<HTMLElement>("[data-mobile-auth-gateway]");
      const gatewayAction = gateway?.querySelector<HTMLElement>("button:not(:disabled),a[href],input:not(:disabled)");
      if (gatewayAction && isPainted(gatewayAction)) return gatewayAction;

      if (!window.__foxiesDeckNativeLandingReady) return null;
      const dashboard = document.querySelector<HTMLElement>("[data-mobile-landing-dashboard]");
      const dashboardAction = dashboard?.querySelector<HTMLElement>("button:not(:disabled),a[href],input:not(:disabled)");
      return dashboardAction && isPainted(dashboardAction) ? dashboardAction : null;
    };

    const schedulePaintConfirmation = () => {
      if (disposed || interactiveReported || firstFrame !== 0 || !findInteractiveTarget()) return;

      firstFrame = window.requestAnimationFrame(() => {
        firstFrame = 0;
        if (disposed || !findInteractiveTarget()) return;

        secondFrame = window.requestAnimationFrame(() => {
          secondFrame = 0;
          if (disposed || !findInteractiveTarget()) return;

          if (!firstDrawReported) {
            firstDrawReported = true;
            reportPocMilestone("screen_first_draw");
          }
          if (!disposed && findInteractiveTarget() && !interactiveReported) {
            interactiveReported = true;
            reportPocMilestone("screen_interactive");
            window.clearInterval(retryTimer);
            observer.disconnect();
          }
        });
      });
    };

    schedulePaintConfirmation();
    observer = new MutationObserver(schedulePaintConfirmation);
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
    retryTimer = window.setInterval(schedulePaintConfirmation, 100);
    const timeout = window.setTimeout(() => {
      observer.disconnect();
      window.clearInterval(retryTimer);
    }, 60_000);

    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      window.clearInterval(retryTimer);
      observer.disconnect();
      if (firstFrame) window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, []);

  return null;
}
