"use client";

import { lazy, Suspense, useEffect, useState } from "react";

const RankUpTestOverlay = lazy(() =>
  import("@/features/progress/components/rank-up-test-overlay").then((module) => ({
    default: module.RankUpTestOverlay,
  })),
);
const ChestOpeningTestOverlay = lazy(() =>
  import("@/features/quiz/components/chest-opening-test-overlay").then((module) => ({
    default: module.ChestOpeningTestOverlay,
  })),
);

export function AppVisualTestOverlayGate() {
  const [testFlags, setTestFlags] = useState({ rank: false, chest: false });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const isEnabled = (key: string) => {
      const value = params.get(key);
      return value === "1" || value === "true";
    };

    setTestFlags({
      rank: isEnabled("rank-up-test"),
      chest: isEnabled("chest-opening-test") || isEnabled("chest-debug"),
    });
  }, []);

  return (
    <>
      {testFlags.rank ? (
        <Suspense fallback={null}>
          <RankUpTestOverlay />
        </Suspense>
      ) : null}
      {testFlags.chest ? (
        <Suspense fallback={null}>
          <ChestOpeningTestOverlay />
        </Suspense>
      ) : null}
    </>
  );
}
