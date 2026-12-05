import { lazy, Suspense, useEffect } from "react";
import { useAuthSession } from "@/features/auth/auth-client";
import { reportPocMilestone } from "./readiness-probe";

const AuthenticatedLandingDashboard = lazy(() =>
  import("./authenticated-app").then((module) => ({
    default: module.VitePocAuthenticatedApp,
  })),
);

export function VitePocLanding() {
  const { user, isSessionReady } = useAuthSession();

  useEffect(() => {
    if (isSessionReady) reportPocMilestone("auth_session_ready");
  }, [isSessionReady]);

  // Keep the full authenticated app, inventory catalogue, and landing route
  // out of the first-use intro/onboarding/auth bundle. The same real app shell
  // is loaded only after a restored or newly authenticated, onboarded session.
  if (!isSessionReady || !user?.profile.onboardingCompleted) return null;

  return (
    <Suspense fallback={null}>
      <AuthenticatedLandingDashboard />
    </Suspense>
  );
}
