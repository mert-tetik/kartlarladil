import { Profiler, useEffect, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";

type ProfileWindow = Window & {
  FoxiesDeckNativeLoading?: {
    reportVitePocMilestone?: (name: string, elapsedMs: number) => void;
  };
  __foxiesDeckVitePocReactProfiles?: Array<Record<string, number | string>>;
};

function report(name: string) {
  performance.mark(`foxies:${name}`);
  const bridge = (window as ProfileWindow).FoxiesDeckNativeLoading?.reportVitePocMilestone;
  if (bridge) bridge.call((window as ProfileWindow).FoxiesDeckNativeLoading, name, Math.round(performance.now()));
}

function MinimalReactScreen() {
  useLayoutEffect(() => report("react_dom_committed"), []);
  useEffect(() => {
    let first = 0;
    let second = 0;
    first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        report("screen_first_draw");
        requestAnimationFrame(() => report("screen_interactive"));
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, []);

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeContent: "center", gap: 16, padding: 24, background: "white", color: "#151515", fontFamily: "Arial, sans-serif", textAlign: "center" }}>
      <h1>Minimal React baseline</h1>
      <button type="button" style={{ minHeight: 48, padding: "0 24px", border: 0, borderRadius: 12, background: "#3980f6", color: "white", font: "inherit" }}>Interactive</button>
    </main>
  );
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Minimal React baseline root is missing.");
performance.mark("foxies:react_bundle_entry");

createRoot(rootElement).render(
  <Profiler
    id="MinimalReactScreen"
    onRender={(id, phase, actualDuration, baseDuration, startTime, commitTime) => {
      const profileWindow = window as ProfileWindow;
      profileWindow.__foxiesDeckVitePocReactProfiles ??= [];
      profileWindow.__foxiesDeckVitePocReactProfiles.push({ id, phase, actualDuration, baseDuration, startTime, commitTime });
    }}
  >
    <MinimalReactScreen />
  </Profiler>,
);
