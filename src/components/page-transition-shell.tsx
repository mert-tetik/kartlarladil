"use client";

import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ROUTE_TRANSITION_COVER_DURATION_MS,
  cancelPendingNavigationTransition,
  consumeSkippedRouteTransition,
  shouldAnimateRouteTransition,
  subscribeRouteTransition,
} from "@/lib/route-transition";
import { cn } from "@/lib/utils";
import { RouteLoadingState } from "@/components/route-loading-state";

const COVER_DURATION_MS = ROUTE_TRANSITION_COVER_DURATION_MS;
const MAX_COVER_DURATION_MS = 2_000;
const ENTER_DURATION_MS = 480;
const MAX_ENTER_DELAY_MS = 360;
const TOTAL_ENTER_DURATION_MS = ENTER_DURATION_MS + MAX_ENTER_DELAY_MS;

type RouteTransitionPhase = "idle" | "covering" | "preparing" | "entering";

function applyRouteTransitionPhase(phase: RouteTransitionPhase) {
  if (phase === "idle") {
    delete document.documentElement.dataset.routeTransition;
    return;
  }

  document.documentElement.dataset.routeTransition = phase;
}

export function PageTransitionShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const isFullScreenRoute =
    pathname === "/learn" ||
    pathname === "/learned" ||
    pathname === "/leaderboard" ||
    pathname === "/contact" ||
    pathname.startsWith("/developer/") ||
    pathname.startsWith("/games/");
  const isAutomationTable =
    pathname === "/content-automation/automations" ||
    pathname === "/content-automation/test-automations";
  const [transitionPhase, setTransitionPhase] = useState<RouteTransitionPhase>("idle");
  const transitionStartedAtRef = useRef<number | null>(null);
  const coverTimerRef = useRef<number | null>(null);
  const coverWatchdogRef = useRef<number | null>(null);
  const entryTimerRef = useRef<number | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const contentObserverRef = useRef<MutationObserver | null>(null);
  const previousRouteKeyRef = useRef(routeKey);
  const previousPathnameRef = useRef(pathname);
  const mainRef = useRef<HTMLElement>(null);

  const clearRouteTransitionItems = useEffectEvent(() => {
    mainRef.current?.querySelectorAll<HTMLElement>("[data-route-transition-item]").forEach((element) => {
      element.removeAttribute("data-route-transition-item");
      element.style.removeProperty("--route-enter-delay");
    });
  });

  const prepareRouteTransitionItems = useEffectEvent((reset = true) => {
    if (reset) {
      clearRouteTransitionItems();
    }

    const root = mainRef.current;
    if (!root) return 0;

    const viewportHeight = Math.max(window.innerHeight, 1);
    const candidates = root.querySelectorAll<HTMLElement>(
      "[data-route-transition-surface], button, a[href], input, select, textarea, [role='button'], h1, h2, h3, h4, p, label, img",
    );

    let itemCount = 0;

    candidates.forEach((element) => {
      // The first pass prepares the complete route. Later mutation passes only
      // add newly-mounted elements so they can never reset an animation that
      // is already in progress.
      if (element.hasAttribute("data-route-transition-item")) {
        return;
      }

      const interactiveParent = element.closest("button, a[href], [role='button']");
      if (interactiveParent && interactiveParent !== element) {
        return;
      }

      const transitionSurfaceParent = element.closest("[data-route-transition-surface]");
      if (transitionSurfaceParent && transitionSurfaceParent !== element) {
        return;
      }

      const rect = element.getBoundingClientRect();
      const computedStyle = window.getComputedStyle(element);
      const isRouteCovering = document.documentElement.dataset.routeTransition === "covering";
      const isVisible =
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom > 0 &&
        rect.top < viewportHeight &&
        computedStyle.display !== "none" &&
        (computedStyle.visibility !== "hidden" || isRouteCovering) &&
        computedStyle.opacity !== "0";
      if (!isVisible) return;

      const verticalProgress = Math.min(1, Math.max(0, rect.top / viewportHeight));
      const delay = Math.round(30 + verticalProgress * (MAX_ENTER_DELAY_MS - 30));
      element.dataset.routeTransitionItem = "";
      element.style.setProperty("--route-enter-delay", `${delay}ms`);
      itemCount += 1;
    });

    return itemCount;
  });

  useEffect(() => {
    function clearTransitionTimers() {
      if (coverTimerRef.current !== null) {
        window.clearTimeout(coverTimerRef.current);
        coverTimerRef.current = null;
      }
      if (coverWatchdogRef.current !== null) {
        window.clearTimeout(coverWatchdogRef.current);
        coverWatchdogRef.current = null;
      }
      if (entryTimerRef.current !== null) {
        window.clearTimeout(entryTimerRef.current);
        entryTimerRef.current = null;
      }
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      contentObserverRef.current?.disconnect();
      contentObserverRef.current = null;
    }

    function startRouteTransition() {
      clearTransitionTimers();
      transitionStartedAtRef.current = window.performance.now();
      applyRouteTransitionPhase("covering");
      setTransitionPhase("covering");
      // If navigation fails before a new route commits, uncover the still
      // usable screen instead of leaving a dark curtain over the entire app.
      coverWatchdogRef.current = window.setTimeout(() => {
        coverWatchdogRef.current = null;
        if (document.documentElement.dataset.routeTransition !== "covering") return;
        transitionStartedAtRef.current = null;
        applyRouteTransitionPhase("idle");
        setTransitionPhase("idle");
      }, MAX_COVER_DURATION_MS);
    }

    function cancelRouteTransition() {
      clearTransitionTimers();
      transitionStartedAtRef.current = null;
      applyRouteTransitionPhase("idle");
      setTransitionPhase("idle");
    }

    const unsubscribe = subscribeRouteTransition(startRouteTransition, cancelRouteTransition);

    return () => {
      unsubscribe();
      clearTransitionTimers();
      // Auth handoff can remount the route shell while its full-screen
      // curtain is covering. Never let that document-wide state hide the
      // newly mounted landing after the old shell has gone away.
      applyRouteTransitionPhase("idle");
    };
  }, []);

  useEffect(() => {
    if (previousRouteKeyRef.current === routeKey) {
      return;
    }

    previousRouteKeyRef.current = routeKey;
    cancelPendingNavigationTransition();
    if (coverWatchdogRef.current !== null) {
      window.clearTimeout(coverWatchdogRef.current);
      coverWatchdogRef.current = null;
    }
    const previousPathname = previousPathnameRef.current;
    previousPathnameRef.current = pathname;

    const isAuthLandingHandoff =
      pathname === "/" && Boolean(document.querySelector("[data-mobile-auth-gateway]"));
    const shouldSkipTransition = consumeSkippedRouteTransition(pathname);

    if (!shouldAnimateRouteTransition(previousPathname, pathname, {
      skipTransition: shouldSkipTransition,
      authGatewayVisible: isAuthLandingHandoff,
    })) {
      transitionStartedAtRef.current = null;
      applyRouteTransitionPhase("idle");
      setTransitionPhase("idle");
      return;
    }

    const elapsed = transitionStartedAtRef.current
      ? window.performance.now() - transitionStartedAtRef.current
      : COVER_DURATION_MS;
    const remainingCoverTime = Math.max(0, COVER_DURATION_MS - elapsed);

    const coverTimer = window.setTimeout(() => {
      const root = mainRef.current;
      let entranceStarted = false;

      function startEntrance() {
        if (entranceStarted) return;
        entranceStarted = true;

        applyRouteTransitionPhase("preparing");
        setTransitionPhase("preparing");
        // Commit the off-screen placement before the entrance animation starts.
        void mainRef.current?.offsetWidth;
        animationFrameRef.current = window.requestAnimationFrame(() => {
          animationFrameRef.current = window.requestAnimationFrame(() => {
            applyRouteTransitionPhase("entering");
            setTransitionPhase("entering");
            entryTimerRef.current = window.setTimeout(() => {
              contentObserverRef.current?.disconnect();
              contentObserverRef.current = null;
              applyRouteTransitionPhase("idle");
              transitionStartedAtRef.current = null;
              setTransitionPhase("idle");
            }, TOTAL_ENTER_DURATION_MS);
          });
        });
      }

      // Do not hold the curtain open for server/client content to settle. The
      // route's loading UI and the first committed target elements are enough
      // to start the same entrance animation immediately. Late-mounted
      // elements are picked up by the observer without blocking navigation.
      prepareRouteTransitionItems();
      startEntrance();

      if (!root) return;

      contentObserverRef.current = new MutationObserver(() => {
        prepareRouteTransitionItems(false);
      });
      contentObserverRef.current.observe(root, { childList: true, subtree: true });
    }, remainingCoverTime);

    coverTimerRef.current = coverTimer;
    return () => {
      window.clearTimeout(coverTimer);
      contentObserverRef.current?.disconnect();
      contentObserverRef.current = null;
      if (entryTimerRef.current !== null) {
        window.clearTimeout(entryTimerRef.current);
        entryTimerRef.current = null;
      }
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [pathname, routeKey]);

  useEffect(() => {
    if (transitionPhase === "idle") {
      applyRouteTransitionPhase("idle");
      clearRouteTransitionItems();
      return;
    }

    applyRouteTransitionPhase(transitionPhase);
  }, [transitionPhase]);

  return (
    <>
      <div
        aria-hidden={transitionPhase !== "covering"}
        className="route-transition-curtain"
      >
        {transitionPhase === "covering" ? (
          <div className="route-transition-loading">
            <RouteLoadingState idPrefix="route-transition-loading" />
          </div>
        ) : null}
      </div>
      <main
        ref={mainRef}
        key={pathname}
        className={cn(
          "page-transition-shell lg:pb-0",
          isAutomationTable && "h-full overflow-hidden pb-0",
          !isFullScreenRoute && !isAutomationTable && "pb-24",
        )}
      >
        {children}
      </main>
    </>
  );
}
