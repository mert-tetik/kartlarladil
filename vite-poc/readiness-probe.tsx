import { useEffect, useLayoutEffect } from "react";
import { notifyNativeCapability } from "@/lib/native-capability-bridge";

declare global {
  interface Window {
    __foxiesDeckVitePocMilestones?: Array<{
      name: string;
      javascriptElapsedMs: number;
      documentElapsedMs: number;
    }>;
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
    __foxiesDeckNativeLandingDataReady?: boolean;
  }
}

const JAVASCRIPT_BOOT_AT = performance.now();
const IS_DIAGNOSTIC_PROFILE = new URLSearchParams(window.location.search).get("__poc_profile") === "1";
let firstContentfulPaintReported = false;
let diagnosticsReported = false;
let domContentLoadedReported = false;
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
  const documentElapsedMs = Math.max(0, Math.round(performance.now()));
  const javascriptElapsedMs = Math.max(0, Math.round(documentElapsedMs - JAVASCRIPT_BOOT_AT));
  if (IS_DIAGNOSTIC_PROFILE) {
    const markerName = `foxies:${name}`;
    performance.mark(markerName);
    if (typeof console.timeStamp === "function") console.timeStamp(markerName);
  }
  window.__foxiesDeckVitePocMilestones ??= [];
  window.__foxiesDeckVitePocMilestones.push({ name, javascriptElapsedMs, documentElapsedMs });
  window.__foxiesDeckVitePocReport = reportPocMilestone;

  notifyNativeCapability("loading", "reportVitePocMilestone", name, javascriptElapsedMs);

  if (IS_DIAGNOSTIC_PROFILE && name === "screen_interactive" && !diagnosticsReported) {
    diagnosticsReported = true;
    reportVitePocDiagnostics();
  }
}

export function reportDocumentReadyMilestone() {
  if (domContentLoadedReported) return;

  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (document.readyState === "complete" || (navigation?.domContentLoadedEventEnd ?? 0) > 0) {
    domContentLoadedReported = true;
    reportPocMilestone("dom_content_loaded");
    return;
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (domContentLoadedReported) return;
    domContentLoadedReported = true;
    reportPocMilestone("dom_content_loaded");
  }, { once: true });
}

function reportVitePocDiagnostics() {
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
  const paints = performance.getEntriesByType("paint");
  const profileWindow = window as Window & {
    __foxiesDeckVitePocReactProfiles?: Window["__foxiesDeckVitePocReactProfiles"];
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

  notifyNativeCapability("loading", "reportVitePocDiagnostics", JSON.stringify(payload));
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

type VitePocReadySurface = {
  element: HTMLElement;
  surface: "auth_gateway" | "landing" | "route";
};

function isPainted(documentRef: Document, element: HTMLElement) {
  const view = documentRef.defaultView;
  if (!view) return false;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= view.innerHeight) return false;

  for (let current: HTMLElement | null = element; current; current = current.parentElement) {
    const style = view.getComputedStyle(current);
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
}

/**
 * Find a visible React screen without requiring an enabled control. Offline
 * mode intentionally blocks actions, but that must not leave the native
 * startup loader covering the already-rendered local application.
 */
export function findVitePocReadySurface(
  documentRef: Document = document,
  landingReady = window.__foxiesDeckNativeLandingReady === true,
): VitePocReadySurface | null {
  const gateway = documentRef.querySelector<HTMLElement>("[data-mobile-auth-gateway]");
  if (gateway && isPainted(documentRef, gateway)) return { element: gateway, surface: "auth_gateway" };

  if (landingReady) {
    const dashboard = documentRef.querySelector<HTMLElement>("[data-mobile-landing-dashboard]");
    if (dashboard && isPainted(documentRef, dashboard)) return { element: dashboard, surface: "landing" };
  }

  const routeSurface = documentRef.querySelector<HTMLElement>("[data-route-transition-surface]");
  return routeSurface && isPainted(documentRef, routeSurface)
    ? { element: routeSurface, surface: "route" }
    : null;
}

export function VitePocReadinessProbe() {
  useLayoutEffect(() => {
    reportPocMilestone("react_dom_committed");
  }, []);

  useEffect(() => {
    reportPocMilestone("react_interactive");

    let landingMountReported = false;
    let landingDataReported = false;

    const reportLandingMount = () => {
      if (landingMountReported || !window.__foxiesDeckNativeLandingReady) return;
      landingMountReported = true;
      reportPocMilestone("landing_dashboard_mounted");
    };

    const reportLandingData = () => {
      if (landingDataReported || !window.__foxiesDeckNativeLandingDataReady) return;
      landingDataReported = true;
      reportPocMilestone("landing_local_data_ready");
    };

    window.addEventListener("foxiesdeck:landing-dashboard-mounted", reportLandingMount);
    window.addEventListener("foxiesdeck:landing-local-data-ready", reportLandingData);
    reportLandingMount();
    reportLandingData();

    let disposed = false;
    let firstDrawReported = false;
    let visibleReported = false;
    let interactiveReported = false;
    let firstFrame = 0;
    let secondFrame = 0;
    let retryTimer = 0;

    const findInteractiveTarget = () => {
      const gateway = document.querySelector<HTMLElement>("[data-mobile-auth-gateway]");
      const gatewayAction = gateway?.querySelector<HTMLElement>("button:not(:disabled),a[href],input:not(:disabled)");
      if (gatewayAction && isPainted(document, gatewayAction)) return { element: gatewayAction, surface: "auth_gateway" as const };

      if (!window.__foxiesDeckNativeLandingReady) return null;
      const dashboard = document.querySelector<HTMLElement>("[data-mobile-landing-dashboard]");
      const dashboardAction = dashboard?.querySelector<HTMLElement>("button:not(:disabled),a[href],input:not(:disabled)");
      return dashboardAction && isPainted(document, dashboardAction)
        ? { element: dashboardAction, surface: "landing" as const }
        : null;
    };

    const schedulePaintConfirmation = () => {
      if (disposed || (visibleReported && interactiveReported) || firstFrame !== 0) return;
      if (!findVitePocReadySurface() && !findInteractiveTarget()) return;

      firstFrame = window.requestAnimationFrame(() => {
        firstFrame = 0;
        if (disposed || (!findVitePocReadySurface() && !findInteractiveTarget())) return;

        secondFrame = window.requestAnimationFrame(() => {
          secondFrame = 0;
          if (disposed) return;
          const readySurface = findVitePocReadySurface();
          const interactiveTarget = findInteractiveTarget();
          if (!readySurface && !interactiveTarget) return;

          if (!firstDrawReported) {
            firstDrawReported = true;
            reportPocMilestone("screen_first_draw");
            const drawnTarget = readySurface ?? interactiveTarget;
            if (drawnTarget) reportPocMilestone(`screen_first_draw_target_${drawnTarget.surface}`);
          }
          if (readySurface && !visibleReported) {
            visibleReported = true;
            reportPocMilestone(`screen_visible_target_${readySurface.surface}`);
            reportPocMilestone("screen_visible");
          }

          if (!disposed && interactiveTarget && !interactiveReported) {
            interactiveReported = true;
            reportPocMilestone(`screen_interactive_target_${interactiveTarget.surface}`);
            reportPocMilestone("screen_interactive");
            window.clearInterval(retryTimer);
            observer.disconnect();
          }
        });
      });
    };

    const observer = new MutationObserver(schedulePaintConfirmation);
    schedulePaintConfirmation();
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
    retryTimer = window.setInterval(schedulePaintConfirmation, 100);
    const timeout = window.setTimeout(() => {
      observer.disconnect();
      window.clearInterval(retryTimer);
    }, 60_000);

    return () => {
      disposed = true;
      window.removeEventListener("foxiesdeck:landing-dashboard-mounted", reportLandingMount);
      window.removeEventListener("foxiesdeck:landing-local-data-ready", reportLandingData);
      window.clearTimeout(timeout);
      window.clearInterval(retryTimer);
      observer.disconnect();
      if (firstFrame) window.cancelAnimationFrame(firstFrame);
      if (secondFrame) window.cancelAnimationFrame(secondFrame);
    };
  }, []);

  return null;
}
