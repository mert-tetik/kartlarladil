"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { PageTransitionShell } from "@/components/page-transition-shell";
import { cn } from "@/lib/utils";

export function RouteAwareShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isAccountPage = pathname === "/profile" || pathname.startsWith("/account/") || pathname === "/contact";
  const hidesMobileBottomNav =
    pathname === "/pricing" ||
    pathname === "/content-automation" ||
    pathname.startsWith("/content-automation/") ||
    pathname === "/developer" ||
    pathname.startsWith("/developer/");
  const isAutomationTable =
    pathname === "/content-automation/automations" ||
    pathname === "/content-automation/test-automations";
  const isGamesLanding = pathname === "/games";
  const isGamePlayRoute = pathname.startsWith("/games/");
  const isFullScreenStudy =
    pathname === "/learn" ||
    pathname === "/learned" ||
    pathname === "/leaderboard" ||
    pathname.startsWith("/games/");

  return (
    <main
      id="main-content"
      data-mobile-hide-bottom-nav={isFullScreenStudy || hidesMobileBottomNav || undefined}
      className={cn(
        "flex-1 outline-none",
        isAutomationTable && "fixed inset-x-0 bottom-0 top-[var(--app-header-height)] z-30 overflow-hidden",
        !isAccountPage && !isFullScreenStudy && !isGamesLanding && !hidesMobileBottomNav && "max-lg:pb-[var(--mobile-nav-bar-height)]",
        (pathname === "/games" || pathname.startsWith("/games/") || pathname === "/leaderboard") &&
          (isGamesLanding
            ? "h-[calc(100dvh-var(--mobile-nav-bar-height))] overflow-hidden lg:h-dvh"
            : isGamePlayRoute
              ? "h-screen overflow-hidden"
              : "h-[calc(100dvh-var(--app-header-height))] overflow-hidden"),
      )}
      tabIndex={-1}
    >
      <PageTransitionShell>{children}</PageTransitionShell>
    </main>
  );
}
