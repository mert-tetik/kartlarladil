import type { ReactNode } from "react";

export function AnalyticsSessionTracker() {
  return null;
}

export function TwaAnalyticsProvider({ children }: { children: ReactNode }) {
  return children;
}

export function NativeLoadingCardsBridge() {
  return null;
}

export function PerformanceDiagnosticsProvider({ children }: { children?: ReactNode }) {
  return children ?? null;
}
