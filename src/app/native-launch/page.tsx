import { MobileLandingDashboard } from "@/app/components/mobile-landing-dashboard";
import { NativeAppLaunchContentGate } from "@/features/auth/components/native-app-launch-content-gate";

/**
 * Native Android's future start route.
 *
 * This route is intentionally small and user-independent. The Android shell
 * enters here before the normal application routes are used; route-specific
 * providers and local-first reconciliation remain available through the
 * native app shell.
 */
export default function NativeLaunchPage() {
  return (
    <NativeAppLaunchContentGate enabled>
      <MobileLandingDashboard />
    </NativeAppLaunchContentGate>
  );
}
