import { Fragment, useLayoutEffect, type ReactNode } from "react";
import { setMobileNavbarBackOverride } from "@/components/mobile-navbar-back";
import { cancelPendingNavigationTransition } from "@/lib/route-transition";

/** Remove app-owned menus and portals whenever the signed-in identity changes. */
export function AuthSessionSurface({
  userId,
  children,
}: {
  userId: string | null;
  children: ReactNode;
}) {
  useLayoutEffect(() => {
    if (userId === null) return;

    // The providers below are about to be replaced. Clear their document-wide
    // back/transition flags synchronously so Android Back cannot target an
    // already-unmounted overlay and no global curtain survives the auth swap.
    setMobileNavbarBackOverride(false);
    cancelPendingNavigationTransition();
    delete document.documentElement.dataset.routeTransition;
    delete document.documentElement.dataset.learnLeaderboardOverlayOpen;
    document.documentElement.removeAttribute("data-quiz-flow-reverse-transition");
  }, [userId]);

  return <Fragment key={userId ?? "guest"}>{children}</Fragment>;
}
