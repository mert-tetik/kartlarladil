type QuizRouteDiagnostic = Record<string, unknown>;

type QuizRouteDiagnosticWindow = Window & {
  __foxiesDeckQuizRoutingDiagnostics?: QuizRouteDiagnostic[];
};

/** Test-only telemetry; production behavior is unchanged when the probe is absent. */
export function recordQuizRouteDiagnostic(diagnostic: QuizRouteDiagnostic) {
  if (typeof window === "undefined") return;

  const events = (window as QuizRouteDiagnosticWindow).__foxiesDeckQuizRoutingDiagnostics;
  if (!Array.isArray(events)) return;

  events.push({
    kind: "app-guard",
    elapsedMs: Math.round(window.performance.now()),
    route: window.location.pathname,
    ...diagnostic,
  });
}
