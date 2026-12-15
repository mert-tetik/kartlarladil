"use client";

import Image from "next/image";
import { cloneElement, Component } from "react";
import type { ReactElement, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MobileAppChoiceScreen } from "@/features/auth/components/mobile-app-choice-screen";
import { MobileAuthScreen } from "@/features/auth/components/mobile-auth-screen";
import { MobileIntroScreen } from "@/features/auth/components/mobile-intro-screen";
import { MobileIntroEyes } from "@/features/auth/components/mobile-intro-eyes";
import {
  MobileAuthMascotTransition,
  type MobileAuthMascotTransitionPhase,
} from "@/features/auth/components/mobile-auth-mascot-transition";
import { MobileOnboardingForm } from "@/features/auth/components/mobile-onboarding-form";
import { MobileSubscriptionOfferScreen } from "@/features/auth/components/mobile-subscription-offer-screen";
import { MobileResetPasswordForm } from "@/features/auth/components/mobile-reset-password-form";
import { MobileUpdatePasswordForm } from "@/features/auth/components/mobile-update-password-form";
import { MobilePasswordRecoveryLoading } from "@/features/auth/components/mobile-password-recovery-loading";
import { MobileGoogleAuthLoading } from "@/features/auth/components/mobile-google-auth-loading";
import {
  GatewayFlowTransition,
  GATEWAY_FLOW_EXIT_DURATION_MS,
  type GatewayFlowDirection,
  type GatewayFlowPhase,
} from "@/features/auth/components/gateway-flow-transition";
import { SERIOUS_LEARNER_EXIT_UNMOUNT_DELAY_MS } from "@/features/auth/serious-learner-animation";
import { useAuthSession } from "@/features/auth/auth-client";
import { AUTH_ACTION_IDLE_STATE } from "@/features/auth/auth-types";
import { completeOnboardingAction } from "@/features/auth/actions";
import { hasNativeCapability, notifyNativeCapability } from "@/lib/native-capability-bridge";
import {
  createMobileTutorialPath,
  getMobileTutorialPreferences,
  MOBILE_GATEWAY_LOGIN_PARAM,
  MOBILE_ONBOARDING_AVATAR_PARAM,
  MOBILE_ONBOARDING_LANGUAGE_PARAM,
  MOBILE_ONBOARDING_UI_LOCALE_PARAM,
  MOBILE_TUTORIAL_PARAM,
  type MobilePreAuthOnboardingPreferences,
} from "@/features/auth/mobile-auth-paths";
import {
  clearGoogleAuthPending,
  GOOGLE_AUTH_PENDING_EVENT,
  getGoogleAuthPendingStartedAt,
  GOOGLE_AUTH_PENDING_TIMEOUT_MS,
} from "@/features/auth/google-auth-flow";
import { useSubscription } from "@/features/subscriptions/subscription-client";
import { shouldKeepMobileGatewayBootstrapVisible } from "@/features/auth/mobile-gateway-bootstrap";
import { readLandingCardLanguage } from "@/app/components/landing-card-language";
import { getOnboardingLanguageDefaults } from "@/features/auth/onboarding-defaults";
import { useDetectedLocale } from "@/i18n/use-detected-locale";
import {
  initTwaModeStore,
  isInstalledApp,
  isIosMobileTestMode,
  isMobileTestMode,
} from "@/features/install-app/twa-mode";
import { useTutorialStore } from "@/features/tutorial/tutorial-store";
import { resetFlowButtonSoundSequence } from "@/lib/flow-button-sound";
import { skipNextRouteTransitionTo } from "@/lib/route-transition";
import { cn } from "@/lib/utils";
import type { LanguageCode } from "@/types/domain";

const BOOTSTRAP_EXIT_DURATION_MS = 320;
const MIN_ONBOARDING_VISUAL_HEIGHT_RATIO = 0.72;
const SERIOUS_LEARNER_TEST_REOPEN_DELAY_MS = 1_000;

type BootstrapPhase = "visible" | "exiting" | "hidden";

function MobileGatewayBootstrap({ phase }: { phase: Exclude<BootstrapPhase, "hidden"> }) {
  return (
    <div
      aria-busy="true"
      className={cn(
        "fixed inset-0 z-[210] flex items-center justify-center bg-[#f76808] px-8 text-white transition-[opacity,transform] duration-300 ease-out lg:hidden",
        phase === "exiting" && "pointer-events-none -translate-y-3 opacity-0",
      )}
      data-mobile-gateway-bootstrap
      role="status"
    >
      <div className="h-12 w-72 max-w-full overflow-hidden">
        <Image
          alt="FoxiesDeck"
          className="h-auto w-full -translate-y-[40%]"
          height={1024}
          priority
          src="/splash.png"
          width={1024}
        />
      </div>
    </div>
  );
}

function OnboardingBackground({ className }: { className?: string }) {
  return (
    <div data-gateway-flow-visual className={cn("pointer-events-none overflow-hidden", className)}>
      <div
        className="absolute inset-0 bg-[url('/onboarding-bg.jpg')] bg-cover bg-bottom bg-no-repeat"
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 bg-gradient-to-t from-background to-transparent"
        aria-hidden="true"
      />
    </div>
  );
}

function GatewayMascotHeader() {
  return (
    <div
      aria-hidden="true"
      className="mobile-auth-mascot-header__eyes"
      data-auth-mascot-header
    >
      <MobileIntroEyes className="relative size-full" />
    </div>
  );
}

type GatewayShellProps = {
  children: ReactNode;
  isTestMode: boolean;
  transitionKey: string;
  isExiting?: boolean;
  isInert?: boolean;
  centered?: boolean;
  showBackground?: boolean;
  fullBleed?: boolean;
  transparentBackground?: boolean;
  backdropColor?: "brand";
  flowButtonSound?: "auth";
  transitionDirection?: GatewayFlowDirection;
  onTransitionCommit?: () => void;
};

function GatewayShell({
  children,
  isTestMode,
  transitionKey,
  isExiting = false,
  isInert = false,
  centered = false,
  showBackground = true,
  fullBleed = false,
  transparentBackground = false,
  backdropColor,
  flowButtonSound,
  transitionDirection = "forward",
  onTransitionCommit,
}: GatewayShellProps) {
  const contentPanelRef = useRef<HTMLDivElement | null>(null);
  const [flowPhase, setFlowPhase] = useState<GatewayFlowPhase>("enter");
  const [displayedLayout, setDisplayedLayout] = useState(() => ({ centered, showBackground, fullBleed }));
  const [hideOnboardingVisual, setHideOnboardingVisual] = useState(false);

  useEffect(() => {
    const contentPanel = contentPanelRef.current;
    if (!contentPanel) return;

    let frameId: number | undefined;
    const updateVisualVisibility = () => {
      const remainingVisualHeight = window.innerHeight - contentPanel.getBoundingClientRect().height;
      const minimumVisualHeight = window.innerWidth * MIN_ONBOARDING_VISUAL_HEIGHT_RATIO;
      const shouldHide = displayedLayout.showBackground && remainingVisualHeight < minimumVisualHeight;

      setHideOnboardingVisual((current) => (current === shouldHide ? current : shouldHide));
    };
    const scheduleVisualVisibilityUpdate = () => {
      if (frameId !== undefined) {
        window.cancelAnimationFrame(frameId);
      }

      frameId = window.requestAnimationFrame(updateVisualVisibility);
    };
    const resizeObserver = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(scheduleVisualVisibilityUpdate);

    resizeObserver?.observe(contentPanel);
    window.addEventListener("resize", scheduleVisualVisibilityUpdate);
    scheduleVisualVisibilityUpdate();

    return () => {
      if (frameId !== undefined) {
        window.cancelAnimationFrame(frameId);
      }

      resizeObserver?.disconnect();
      window.removeEventListener("resize", scheduleVisualVisibilityUpdate);
    };
  }, [children, displayedLayout.showBackground]);

  const shouldShowOnboardingVisual = displayedLayout.showBackground && !hideOnboardingVisual;
  const showMascotHeader = flowButtonSound === "auth";
  const transitionedChildren = (
    <GatewayFlowTransition
      forceExit={isExiting}
      direction={transitionDirection}
      transitionKey={transitionKey}
      onCommit={() => {
        setDisplayedLayout({ centered, showBackground, fullBleed });
        onTransitionCommit?.();
      }}
      onPhaseChange={setFlowPhase}
    >
      {children}
    </GatewayFlowTransition>
  );

  return (
    <div
      data-mobile-auth-gateway
      data-gateway-shell-closing={isExiting ? "true" : "false"}
      data-gateway-shell-opaque={transparentBackground ? "false" : "true"}
      data-auth-mascot-layout={showMascotHeader ? "true" : undefined}
      data-gateway-flow-direction={transitionDirection}
      aria-hidden={isInert || undefined}
      inert={isInert}
      data-tap-vibration="firm"
      data-flow-button-sound={flowButtonSound}
      className={cn(
        "fixed inset-0 isolate overflow-hidden",
        transparentBackground ? "z-[220] bg-transparent" : "z-[100]",
        !isTestMode && "max-lg:block lg:hidden",
        flowPhase === "exit" ? "gateway-flow-shell--exit" : "gateway-flow-shell--enter",
      )}
    >
      <div
        aria-hidden="true"
        data-gateway-shell-backdrop
        data-gateway-shell-backdrop-color={backdropColor}
        className={cn(
          "pointer-events-none absolute inset-0 z-0",
          backdropColor === "brand"
            ? "bg-[#f76808]"
            : !transparentBackground && "bg-background",
        )}
      />
      {showMascotHeader ? <GatewayMascotHeader /> : null}
      {(displayedLayout.centered || displayedLayout.fullBleed) && displayedLayout.showBackground ? (
        <OnboardingBackground className="absolute inset-x-0 top-0 z-0 h-1/2" />
      ) : null}
      {displayedLayout.fullBleed ? (
        <div className="relative z-10 flex h-full w-full items-stretch justify-center">
          <div className="flex h-full w-full justify-center">{transitionedChildren}</div>
        </div>
      ) : displayedLayout.centered ? (
        <div className={cn(
          "relative z-10 flex h-full min-h-0 w-full items-center justify-center px-6",
          showMascotHeader
            ? "pt-[max(14rem,calc(env(safe-area-inset-top)+13rem))] pb-[max(1rem,env(safe-area-inset-bottom))]"
            : "py-[max(1.5rem,env(safe-area-inset-bottom))]",
        )} data-auth-content-below-mascot={showMascotHeader ? "true" : undefined}>
          <div className={cn(
            "flex w-full min-h-0 justify-center",
            showMascotHeader && "max-h-full overflow-y-auto pb-3",
          )}>{transitionedChildren}</div>
        </div>
      ) : (
        <div className={cn(
          "relative z-10 grid h-full w-full",
          shouldShowOnboardingVisual ? "grid-rows-[minmax(0,1fr)_auto]" : "grid-rows-1",
        )}>
          {shouldShowOnboardingVisual ? (
            <OnboardingBackground className="relative h-full w-full" />
          ) : null}
          <div className={cn(
            "flex w-full justify-center",
            shouldShowOnboardingVisual ? "items-end" : "items-center",
          )}>
            <div
              ref={contentPanelRef}
              className={cn(
                "flex w-full justify-center px-6",
                shouldShowOnboardingVisual && "pb-[max(4rem,env(safe-area-inset-bottom))]",
              )}
            >
              {transitionedChildren}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

type GatewayPresenceProps = {
  gateway: ReactElement<GatewayShellProps> | null;
  isInert: boolean;
  onTransitionCommit: () => void;
};

type GatewayPresenceState = {
  retainedGateway: ReactElement<GatewayShellProps> | null;
  shouldFadeOnClose: boolean;
  isClosing: boolean;
};

class GatewayPresence extends Component<GatewayPresenceProps, GatewayPresenceState> {
  state: GatewayPresenceState = {
    retainedGateway: this.props.gateway,
    shouldFadeOnClose: Boolean(this.props.gateway && !this.props.gateway.props.transparentBackground),
    isClosing: false,
  };

  private closeTimer: number | null = null;

  static getDerivedStateFromProps(
    props: GatewayPresenceProps,
    state: GatewayPresenceState,
  ): Partial<GatewayPresenceState> | null {
    if (props.gateway) {
      if (props.gateway === state.retainedGateway && !state.isClosing) return null;

      return {
        retainedGateway: props.gateway,
        shouldFadeOnClose: !props.gateway.props.transparentBackground,
        isClosing: false,
      };
    }

    if (state.isClosing || !state.retainedGateway) return null;
    if (state.shouldFadeOnClose) return { isClosing: true };
    return { retainedGateway: null, shouldFadeOnClose: false };
  }

  componentDidUpdate(_previousProps: GatewayPresenceProps, previousState: GatewayPresenceState) {
    if (this.props.gateway) {
      this.clearCloseTimer();
      return;
    }

    if (this.state.isClosing && !previousState.isClosing) {
      this.closeTimer = window.setTimeout(() => {
        this.closeTimer = null;
        this.setState({ retainedGateway: null, shouldFadeOnClose: false, isClosing: false });
      }, GATEWAY_FLOW_EXIT_DURATION_MS + 50);
    }
  }

  componentWillUnmount() {
    this.clearCloseTimer();
  }

  private clearCloseTimer() {
    if (this.closeTimer === null) return;
    window.clearTimeout(this.closeTimer);
    this.closeTimer = null;
  }

  render() {
    const gateway = this.props.gateway ?? this.state.retainedGateway;
    if (!gateway) return null;

    const displayedGateway = this.state.isClosing
      ? cloneElement(gateway, { isExiting: true })
      : gateway;

    return cloneElement(displayedGateway, {
      isInert: this.props.isInert,
      onTransitionCommit: this.props.onTransitionCommit,
    });
  }
}

const WEB_CHOICE_KEY = "foxiesdeck:mobile-web-choice";
const LOGOUT_AUTH_KEY = "foxiesdeck:mobile-logout-auth";
const LOGOUT_AUTH_EVENT = "foxiesdeck:mobile-logout-auth-requested";
const MOBILE_LOGIN_LANGUAGE_REFRESH_PARAM = "mobileLanguageRefresh";
const MOBILE_BREAKPOINT = 1024;

const PUBLIC_MOBILE_PATHS = [
  "/add-to-home-screen",
  "/content-automation",
  "/visual-test-missions",
  "/visual-test-card",
];
const SERIOUS_LEARNER_TEST_PARAM = "serious-learner-test";
const MOBILE_RESET_PASSWORD_PATH = "/reset-password";
const MOBILE_UPDATE_PASSWORD_PATH = "/account/update-password";
const MOBILE_PASSWORD_RECOVERY_PATH = "/auth/recovery";

function getIsMobileViewport() {
  if (typeof window === "undefined") return false;
  return window.innerWidth < MOBILE_BREAKPOINT;
}

function readWebChoice(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.sessionStorage.getItem(WEB_CHOICE_KEY) === "true" ||
    window.sessionStorage.getItem(LOGOUT_AUTH_KEY) === "1"
  );
}

function saveWebChoice() {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(WEB_CHOICE_KEY, "true");
}

function replaceUrlWithoutQueryParams(paramsToRemove: readonly string[]) {
  if (typeof window === "undefined") return;

  const url = new URL(window.location.href);
  let changed = false;

  for (const param of paramsToRemove) {
    if (!url.searchParams.has(param)) continue;
    url.searchParams.delete(param);
    changed = true;
  }

  if (!changed) return;

  window.history.replaceState(
    window.history.state,
    "",
    `${url.pathname}${url.search}${url.hash}`,
  );
}

function clearCompletedAuthFlowParams() {
  replaceUrlWithoutQueryParams([
    MOBILE_GATEWAY_LOGIN_PARAM,
    MOBILE_LOGIN_LANGUAGE_REFRESH_PARAM,
    MOBILE_TUTORIAL_PARAM,
    MOBILE_ONBOARDING_UI_LOCALE_PARAM,
    MOBILE_ONBOARDING_LANGUAGE_PARAM,
    MOBILE_ONBOARDING_AVATAR_PARAM,
    "showOffer",
  ]);
}

export function MobileAuthGateway({ countryCode }: { countryCode: string | null }) {
  const detectedLocale = useDetectedLocale();
  const { user, clearUser, isSessionReady, refreshProfile, updateProfileField } = useAuthSession();
  const { entitlements } = useSubscription();
  const activateTutorial = useTutorialStore((state) => state.activate);
  const deactivateTutorial = useTutorialStore((state) => state.deactivate);
  const resetTutorial = useTutorialStore((state) => state.reset);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isSeriousLearnerTestMode =
    searchParams.get(SERIOUS_LEARNER_TEST_PARAM) === "1" ||
    searchParams.get(SERIOUS_LEARNER_TEST_PARAM) === "true";
  const [mounted, setMounted] = useState(false);
  const [savedLearningLanguageCode, setSavedLearningLanguageCode] = useState<LanguageCode | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(getIsMobileViewport);
  const [hasChosenWeb, setHasChosenWeb] = useState(() =>
    isIosMobileTestMode() ? false : readWebChoice(),
  );
  const [logoutLoginRequested, setLogoutLoginRequested] = useState(false);
  const logoutLoginRequestedRef = useRef(false);
  const [onboardingCompletedInSession, setOnboardingCompletedInSession] = useState(false);
  const [mobileAuthMode, setMobileAuthMode] = useState<
    "google" | "email-login" | "email-register" | "email-reset"
  >("google");
  const [guestFlowStep, setGuestFlowStep] = useState<"intro" | "onboarding" | "auth">("intro");
  const [gatewayTransitionDirection, setGatewayTransitionDirection] = useState<GatewayFlowDirection>("forward");
  const [preAuthBackTarget, setPreAuthBackTarget] = useState<"intro" | "auth">("intro");
  const [keepOrangeIntroBackground, setKeepOrangeIntroBackground] = useState(false);
  const [authModeAfterPreAuth, setAuthModeAfterPreAuth] = useState<"google" | "email-register">("google");
  const [preAuthPreferences, setPreAuthPreferences] = useState<MobilePreAuthOnboardingPreferences | null>(null);
  const [mascotTransitionPhase, setMascotTransitionPhase] =
    useState<MobileAuthMascotTransitionPhase | null>(null);
  const [tutorialProfileSaveFailed, setTutorialProfileSaveFailed] = useState(false);
  const [offerSeen, setOfferSeen] = useState(false);
  const [offerActive, setOfferActive] = useState(false);
  const [offerExitPending, setOfferExitPending] = useState(false);
  const [gatewayExitPending, setGatewayExitPending] = useState(false);
  const [seriousLearnerTestOpen, setSeriousLearnerTestOpen] = useState(
    isSeriousLearnerTestMode,
  );
  const [seriousLearnerTestClosing, setSeriousLearnerTestClosing] = useState(false);
  const [bootstrapPhase, setBootstrapPhase] = useState<BootstrapPhase>("visible");
  const [isGoogleAuthCompleting, setIsGoogleAuthCompleting] = useState(
    () => getGoogleAuthPendingStartedAt() !== null,
  );
  const bootstrapFinishedRef = useRef(false);
  const seriousLearnerTestTimerRef = useRef<number | null>(null);
  const gatewayExitTimerRef = useRef<number | null>(null);
  const authButtonSoundFlowActiveRef = useRef(false);
  const tutorialResumeStartedRef = useRef(false);
  const tutorialResumeFinishedRef = useRef(false);
  const mascotTransitionPhaseRef = useRef<MobileAuthMascotTransitionPhase | null>(null);
  const pendingMascotActionRef = useRef<(() => void) | null>(null);
  const mascotTransitionTimerRef = useRef<number | null>(null);

  function updateMascotTransitionPhase(phase: MobileAuthMascotTransitionPhase | null) {
    mascotTransitionPhaseRef.current = phase;
    setMascotTransitionPhase(phase);
  }

  function clearMascotTransitionTimer() {
    if (mascotTransitionTimerRef.current === null) return;
    window.clearTimeout(mascotTransitionTimerRef.current);
    mascotTransitionTimerRef.current = null;
  }

  function finishMascotTransition() {
    if (
      mascotTransitionPhaseRef.current !== "revealing" &&
      mascotTransitionPhaseRef.current !== "reverse-revealing"
    ) return;
    clearMascotTransitionTimer();
    updateMascotTransitionPhase(null);
  }

  function handleMascotCoverComplete() {
    if (mascotTransitionPhaseRef.current !== "covering") return;
    clearMascotTransitionTimer();
    updateMascotTransitionPhase("covered");
    const pendingAction = pendingMascotActionRef.current;
    pendingMascotActionRef.current = null;
    pendingAction?.();
  }

  function handleMascotDestinationReady() {
    const isBackwardReveal = mascotTransitionPhaseRef.current === "reverse-covering";
    if (mascotTransitionPhaseRef.current === "covered") {
      updateMascotTransitionPhase("revealing");
    } else if (isBackwardReveal) {
      updateMascotTransitionPhase("reverse-revealing");
    } else {
      return;
    }
    clearMascotTransitionTimer();
    const revealDuration = isBackwardReveal ? 850 : 700;
    mascotTransitionTimerRef.current = window.setTimeout(finishMascotTransition, revealDuration);
  }

  function runWithMascotTransition(action: () => void, direction: GatewayFlowDirection = "forward") {
    if (mascotTransitionPhaseRef.current !== null) return;
    setKeepOrangeIntroBackground(true);
    setGatewayTransitionDirection(direction);

    if (direction === "backward") {
      pendingMascotActionRef.current = null;
      updateMascotTransitionPhase("reverse-covering");
      action();
      return;
    }

    pendingMascotActionRef.current = action;
    updateMascotTransitionPhase("covering");
    mascotTransitionTimerRef.current = window.setTimeout(handleMascotCoverComplete, 850);
  }

  useEffect(() => () => {
    if (mascotTransitionTimerRef.current !== null) {
      window.clearTimeout(mascotTransitionTimerRef.current);
    }
  }, []);

  const navigateHomeWithoutEntrance = useCallback(() => {
    const currentUrl = new URL(window.location.href);
    clearCompletedAuthFlowParams();

    if (currentUrl.pathname !== "/") {
      skipNextRouteTransitionTo("/");
    }
    if (currentUrl.pathname === "/") return;

    router.replace("/");
  }, [router]);

  const finishMobileTutorialLogin = useCallback(() => {
    if (tutorialResumeFinishedRef.current) return;
    tutorialResumeFinishedRef.current = true;

    resetTutorial();
    activateTutorial();
    setOnboardingCompletedInSession(true);
    setOfferSeen(true);
    setOfferActive(false);
    setOfferExitPending(false);
    setGatewayExitPending(false);
    tutorialResumeStartedRef.current = true;
    clearCompletedAuthFlowParams();
    navigateHomeWithoutEntrance();
  }, [activateTutorial, navigateHomeWithoutEntrance, resetTutorial]);

  useEffect(() => {
    setMounted(true);
    setSavedLearningLanguageCode(readLandingCardLanguage());
    initTwaModeStore();

    function handleResize() {
      setIsMobileViewport(getIsMobileViewport);
    }

    function handleLogoutAuthRequested() {
      clearUser();
      deactivateTutorial();
      setHasChosenWeb(true);
      logoutLoginRequestedRef.current = true;
      setLogoutLoginRequested(true);
      setMobileAuthMode("google");
      setGuestFlowStep("auth");
      setPreAuthPreferences(null);
      setAuthModeAfterPreAuth("google");
      clearGoogleAuthPending();
      setIsGoogleAuthCompleting(false);
      setOfferActive(false);
      setOfferExitPending(false);
      setOfferSeen(false);
      setGatewayExitPending(false);
      setOnboardingCompletedInSession(false);
      setTutorialProfileSaveFailed(false);
      tutorialResumeStartedRef.current = false;
      tutorialResumeFinishedRef.current = false;
      if (gatewayExitTimerRef.current !== null) {
        window.clearTimeout(gatewayExitTimerRef.current);
        gatewayExitTimerRef.current = null;
      }
    }

    window.addEventListener("resize", handleResize);
    window.addEventListener(LOGOUT_AUTH_EVENT, handleLogoutAuthRequested);

    if (window.sessionStorage.getItem(LOGOUT_AUTH_KEY) === "1") {
      window.sessionStorage.removeItem(LOGOUT_AUTH_KEY);
    }

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener(LOGOUT_AUTH_EVENT, handleLogoutAuthRequested);
    };
  }, [clearUser, deactivateTutorial]);

  useEffect(() => {
    if (!mounted) return;

    const handleGoogleAuthPendingChange = () => {
      setIsGoogleAuthCompleting(getGoogleAuthPendingStartedAt() !== null);
    };

    window.addEventListener(GOOGLE_AUTH_PENDING_EVENT, handleGoogleAuthPendingChange);
    return () => window.removeEventListener(GOOGLE_AUTH_PENDING_EVENT, handleGoogleAuthPendingChange);
  }, [mounted]);

  useEffect(() => {
    if (!user) return;
    clearGoogleAuthPending();
  }, [user]);

  useEffect(() => {
    if (!mounted || user || !isGoogleAuthCompleting) return;

    const startedAt = getGoogleAuthPendingStartedAt();
    if (startedAt === null) return;

    const remainingMs = Math.max(0, GOOGLE_AUTH_PENDING_TIMEOUT_MS - (Date.now() - startedAt));
    const timeout = window.setTimeout(clearGoogleAuthPending, remainingMs);
    return () => window.clearTimeout(timeout);
  }, [isGoogleAuthCompleting, mounted, user]);

  const hasCompletedOnboarding = Boolean(
    user?.profile.onboardingCompleted || onboardingCompletedInSession,
  );
  const isMobileTutorialAuthReturn = searchParams.get(MOBILE_TUTORIAL_PARAM) === "1";
  const needsOnboarding = Boolean(user && !hasCompletedOnboarding);
  const isAlreadySubscribed =
    entitlements?.effectivePlan != null && entitlements.effectivePlan !== "free";
  const isOfferTriggered = searchParams.get("showOffer") === "1";
  const isRankUpTestMode = searchParams.get("rank-up-test") === "1" || searchParams.get("rank-up-test") === "true";
  const isOfferEligible = Boolean(
    user &&
    hasCompletedOnboarding &&
    !offerSeen &&
    !isMobileTutorialAuthReturn &&
    isOfferTriggered &&
    !isAlreadySubscribed,
  );
  const needsAuth = !user;
  const shouldRefreshLoginLanguages = Boolean(
    user &&
    hasCompletedOnboarding &&
    searchParams.get(MOBILE_LOGIN_LANGUAGE_REFRESH_PARAM) === "1",
  );
  const isMobileResetPasswordPath = pathname === MOBILE_RESET_PASSWORD_PATH;
  const isMobileUpdatePasswordPath = pathname === MOBILE_UPDATE_PASSWORD_PATH;
  const isRecoveryFlow = searchParams.get("recovery") === "1";
  const isMobilePasswordRecoveryPath = pathname === MOBILE_PASSWORD_RECOVERY_PATH;
  const loginMessage = searchParams.get("message")?.toLowerCase() ?? "";
  const isMobilePasswordRecoveryError =
    pathname === "/login" &&
    (loginMessage.includes("code verifier") || loginMessage.includes("pkce"));
  const shouldOpenMobileGatewayLogin = searchParams.get(MOBILE_GATEWAY_LOGIN_PARAM) === "1";
  const searchParamsKey = searchParams.toString();
  const mobileTutorialPreferences = useMemo(
    () => getMobileTutorialPreferences(`${pathname}?${searchParamsKey}`),
    [pathname, searchParamsKey],
  );
  const authOnboardingPreferences = preAuthPreferences ?? mobileTutorialPreferences;
  const isDirectAuthEntry =
    pathname === "/login" ||
    pathname === "/register" ||
    shouldOpenMobileGatewayLogin ||
    logoutLoginRequested;
  const activeGuestFlowStep = isDirectAuthEntry ? "auth" : guestFlowStep;
  const mobileAuthNextPath = createMobileTutorialPath(preAuthPreferences);
  const learningLanguageCode =
    preAuthPreferences?.preferredLanguageCode ??
    mobileTutorialPreferences?.preferredLanguageCode ??
    user?.profile.preferredLanguageCode ??
    savedLearningLanguageCode ??
    getOnboardingLanguageDefaults(countryCode, detectedLocale).preferredLanguageCode;
  const hasNativeGoogleAuthCallback =
    searchParams.has("nativeAuthCode") || searchParams.has("nativeAuthError");
  const isGoogleAuthHandoffPending = isGoogleAuthCompleting || hasNativeGoogleAuthCallback;
  const isExplicitAuthEntryPending =
    !user &&
    !isSessionReady &&
    (shouldOpenMobileGatewayLogin || logoutLoginRequested);
  // The logout marker can survive a native OAuth handoff in the WebView URL.
  // It must not override a session that is still being restored or cover the callback loader.
  const isForcedMobileLogin =
    isSessionReady &&
    !user &&
    !isGoogleAuthHandoffPending &&
    (shouldOpenMobileGatewayLogin || logoutLoginRequested);

  useEffect(() => {
    if (!mounted || !user || !shouldOpenMobileGatewayLogin) return;

    replaceUrlWithoutQueryParams([MOBILE_GATEWAY_LOGIN_PARAM]);
  }, [mounted, shouldOpenMobileGatewayLogin, user]);

  useEffect(() => {
    if (!mounted || !user || !isMobileTutorialAuthReturn || tutorialResumeStartedRef.current) return;

    tutorialResumeStartedRef.current = true;
    if (!mobileTutorialPreferences) {
      if (user.profile.onboardingCompleted) finishMobileTutorialLogin();
      return;
    }

    const formData = new FormData();
    formData.set("preferredUiLocale", mobileTutorialPreferences.preferredUiLocale);
    formData.set("preferredLanguageCode", mobileTutorialPreferences.preferredLanguageCode);
    formData.set("preferredTier", "all");
    formData.set("profilePictureIndex", String(mobileTutorialPreferences.profilePictureIndex));
    formData.set("skipRedirect", "on");

    void completeOnboardingAction(AUTH_ACTION_IDLE_STATE, formData)
      .then((result) => {
        if (result.status !== "success") {
          if (user.profile.onboardingCompleted) {
            updateProfileField({
              preferredUiLocale: mobileTutorialPreferences.preferredUiLocale,
              preferredLanguageCode: mobileTutorialPreferences.preferredLanguageCode,
              preferredTier: "all",
              profilePictureIndex: mobileTutorialPreferences.profilePictureIndex,
            });
            finishMobileTutorialLogin();
          } else {
            setTutorialProfileSaveFailed(true);
          }
          return;
        }

        updateProfileField({
          preferredUiLocale: mobileTutorialPreferences.preferredUiLocale,
          preferredLanguageCode: mobileTutorialPreferences.preferredLanguageCode,
          preferredTier: "all",
          profilePictureIndex: mobileTutorialPreferences.profilePictureIndex,
          onboardingCompleted: true,
        });
        void refreshProfile().catch(() => undefined);
        finishMobileTutorialLogin();
      })
      .catch(() => {
        if (user.profile.onboardingCompleted) {
          updateProfileField({
            preferredUiLocale: mobileTutorialPreferences.preferredUiLocale,
            preferredLanguageCode: mobileTutorialPreferences.preferredLanguageCode,
            preferredTier: "all",
            profilePictureIndex: mobileTutorialPreferences.profilePictureIndex,
          });
          finishMobileTutorialLogin();
          return;
        }

        setTutorialProfileSaveFailed(true);
      });
  }, [
    finishMobileTutorialLogin,
    isMobileTutorialAuthReturn,
    mobileTutorialPreferences,
    mounted,
    refreshProfile,
    updateProfileField,
    user,
  ]);

  useEffect(() => {
    if (!isSeriousLearnerTestMode) return;

    setSeriousLearnerTestOpen(true);
    return () => {
      if (seriousLearnerTestTimerRef.current !== null) {
        window.clearTimeout(seriousLearnerTestTimerRef.current);
        seriousLearnerTestTimerRef.current = null;
      }
    };
  }, [isSeriousLearnerTestMode]);

  useEffect(() => {
    return () => {
      if (gatewayExitTimerRef.current !== null) {
        window.clearTimeout(gatewayExitTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isOfferEligible) {
      setOfferActive(true);
    }
  }, [isOfferEligible]);

  useEffect(() => {
    if (!user || offerSeen || isAlreadySubscribed) {
      setOfferActive(false);
    }
    if (!user) {
      deactivateTutorial();
      setOnboardingCompletedInSession(false);
      setOfferSeen(false);
      setOfferExitPending(false);
      setGatewayExitPending(false);
    }
  }, [user, offerSeen, isAlreadySubscribed, deactivateTutorial]);

  useEffect(() => {
    if (!user || !logoutLoginRequestedRef.current) return;

    logoutLoginRequestedRef.current = false;
    setLogoutLoginRequested(false);
  }, [user]);

  const shouldShowOffer = !isAlreadySubscribed && (isOfferEligible || offerActive);
  const shouldRenderOffer = Boolean(user && (shouldShowOffer || offerExitPending));
  const shouldWaitForTutorialProfileSave = Boolean(
    mounted &&
    user &&
    isMobileTutorialAuthReturn &&
    mobileTutorialPreferences &&
    !tutorialResumeFinishedRef.current &&
    !tutorialProfileSaveFailed,
  );

  const isPublicMobilePath = PUBLIC_MOBILE_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  const isTestMode = isMobileTestMode();
  const isIosTestMode = isIosMobileTestMode();
  const showGateway =
    isTestMode ||
    isSeriousLearnerTestMode ||
    gatewayExitPending ||
    isForcedMobileLogin ||
    (isMobileViewport && (
      isGoogleAuthCompleting ||
      hasNativeGoogleAuthCallback ||
      isExplicitAuthEntryPending ||
      (isSessionReady && (
        needsAuth ||
        needsOnboarding ||
        shouldRefreshLoginLanguages ||
        shouldShowOffer ||
        isMobileResetPasswordPath ||
        isMobileUpdatePasswordPath ||
        isMobilePasswordRecoveryPath ||
        isMobilePasswordRecoveryError
      ))
    ));

  const isAuthButtonSoundFlowActive = Boolean(
    showGateway &&
    !isPublicMobilePath &&
    !isRankUpTestMode &&
    !isSeriousLearnerTestMode &&
    (needsAuth || needsOnboarding || shouldRefreshLoginLanguages),
  );

  useEffect(() => {
    if (isAuthButtonSoundFlowActive && !authButtonSoundFlowActiveRef.current) {
      resetFlowButtonSoundSequence("auth");
    }
    authButtonSoundFlowActiveRef.current = isAuthButtonSoundFlowActive;
  }, [isAuthButtonSoundFlowActive]);

  const shouldKeepBootstrapVisible = shouldKeepMobileGatewayBootstrapVisible({
    mounted,
    isPublicMobilePath,
    isRankUpTestMode,
  });

  useEffect(() => {
    if (bootstrapFinishedRef.current) return;

    if (shouldKeepBootstrapVisible) {
      const resumeFrame = window.requestAnimationFrame(() => setBootstrapPhase("visible"));
      return () => window.cancelAnimationFrame(resumeFrame);
    }

    const exitFrame = window.requestAnimationFrame(() => setBootstrapPhase("exiting"));
    const finishTimer = window.setTimeout(() => {
      bootstrapFinishedRef.current = true;
      setBootstrapPhase("hidden");
    }, BOOTSTRAP_EXIT_DURATION_MS);

    return () => {
      window.cancelAnimationFrame(exitFrame);
      window.clearTimeout(finishTimer);
    };
  }, [shouldKeepBootstrapVisible]);

  useEffect(() => {
    if (!mounted || bootstrapPhase !== "hidden") return;
    notifyNativeCapability("loading", "setBootstrapReady");
  }, [bootstrapPhase, mounted]);

  const isInstalled = isInstalledApp() && !isTestMode;
  const isNativeShell =
    mounted &&
    typeof window !== "undefined" &&
    hasNativeCapability("loading");

  function handleContinueOnWeb() {
    saveWebChoice();
    setHasChosenWeb(true);
  }

  function handleOnboardingComplete() {
    runWithMascotTransition(finishMobileTutorialLogin);
  }

  function handleLoginLanguageRefreshComplete() {
    runWithMascotTransition(finishMobileTutorialLogin);
  }

  function handleStartLearning() {
    runWithMascotTransition(() => {
      setPreAuthPreferences(null);
      setPreAuthBackTarget("intro");
      setAuthModeAfterPreAuth("google");
      setGuestFlowStep("onboarding");
    });
  }

  function handleIntroLogin() {
    setGatewayTransitionDirection("forward");
    setPreAuthPreferences(null);
    setMobileAuthMode("google");
    setAuthModeAfterPreAuth("google");
    setGuestFlowStep("auth");
  }

  function handleAuthModeChange(mode: "google" | "email-login" | "email-register" | "email-reset") {
    if (mode === mobileAuthMode) return;
    const isBackwardModeChange =
      mode === "google" ||
      (mode === "email-login" && (mobileAuthMode === "email-reset" || mobileAuthMode === "email-register"));
    setGatewayTransitionDirection(isBackwardModeChange ? "backward" : "forward");
    setMobileAuthMode(mode);
  }

  function handleAuthBack() {
    if (mobileAuthMode !== "google") {
      handleAuthModeChange(mobileAuthMode === "email-reset" ? "email-login" : "google");
      return;
    }

    if (authOnboardingPreferences) {
      setGatewayTransitionDirection("backward");
      setPreAuthPreferences(authOnboardingPreferences);
      setGuestFlowStep("onboarding");
      return;
    }

    setGatewayTransitionDirection("backward");
    setPreAuthPreferences(null);
    setGuestFlowStep("intro");
    setLogoutLoginRequested(false);
    if (pathname !== "/" || shouldOpenMobileGatewayLogin || logoutLoginRequested) {
      skipNextRouteTransitionTo("/");
      router.replace("/");
    }
  }

  function handlePreAuthOnboardingBack() {
    if (preAuthBackTarget === "auth") {
      setGatewayTransitionDirection("backward");
      setGuestFlowStep("auth");
      return;
    }

    runWithMascotTransition(() => {
      setPreAuthPreferences(null);
      setGuestFlowStep("intro");
    }, "backward");
  }

  function handleRouteBack() {
    if (window.history.length > 1) {
      router.back();
      return;
    }

    router.replace("/");
  }

  function handleRegistrationRequest() {
    setGatewayTransitionDirection("forward");
    setPreAuthBackTarget("auth");
    setAuthModeAfterPreAuth("email-register");
    setGuestFlowStep("onboarding");
  }

  function handlePreAuthOnboardingComplete(preferences?: MobilePreAuthOnboardingPreferences) {
    if (!preferences) return;
    setGatewayTransitionDirection("forward");
    setPreAuthPreferences(preferences);
    setMobileAuthMode(authModeAfterPreAuth);
    setAuthModeAfterPreAuth("google");
    setGuestFlowStep("auth");
  }

  function handleContinueFree() {
    if (isSeriousLearnerTestMode) {
      if (seriousLearnerTestClosing) return;

      if (seriousLearnerTestTimerRef.current !== null) {
        window.clearTimeout(seriousLearnerTestTimerRef.current);
      }
      setSeriousLearnerTestClosing(true);
      seriousLearnerTestTimerRef.current = window.setTimeout(() => {
        setSeriousLearnerTestOpen(false);
        setSeriousLearnerTestClosing(false);
        seriousLearnerTestTimerRef.current = window.setTimeout(() => {
          seriousLearnerTestTimerRef.current = null;
          setSeriousLearnerTestOpen(true);
        }, SERIOUS_LEARNER_TEST_REOPEN_DELAY_MS);
      }, SERIOUS_LEARNER_EXIT_UNMOUNT_DELAY_MS);
      return;
    }

    if (gatewayExitTimerRef.current !== null) return;

    activateTutorial();
    setOfferExitPending(true);
    setGatewayExitPending(true);
    gatewayExitTimerRef.current = window.setTimeout(() => {
      gatewayExitTimerRef.current = null;
      setOfferSeen(true);
      setOfferActive(false);
      setOfferExitPending(false);
      setGatewayExitPending(false);
      navigateHomeWithoutEntrance();
    }, SERIOUS_LEARNER_EXIT_UNMOUNT_DELAY_MS);
  }

  let gateway: ReactNode = null;

  if (
    (mounted || shouldOpenMobileGatewayLogin) &&
    showGateway &&
    !isPublicMobilePath &&
    !isRankUpTestMode &&
    (!isSeriousLearnerTestMode || seriousLearnerTestOpen)
  ) {
    if (isForcedMobileLogin) {
      gateway = (
        <GatewayShell
          centered
          flowButtonSound="auth"
          isTestMode={isTestMode}
          showBackground={false}
          transparentBackground
          transitionDirection={gatewayTransitionDirection}
          transitionKey={`auth-${mobileAuthMode}`}
        >
          <MobileAuthScreen
            mode={mobileAuthMode}
            nextPath={mobileAuthNextPath}
            learningLanguageCode={learningLanguageCode}
            onBack={handleAuthBack}
            onRequestRegistration={preAuthPreferences ? undefined : handleRegistrationRequest}
            onModeChange={handleAuthModeChange}
          />
        </GatewayShell>
      );
    } else if ((isGoogleAuthCompleting || hasNativeGoogleAuthCallback || isExplicitAuthEntryPending) && needsAuth) {
      gateway = (
        <GatewayShell
          centered
          flowButtonSound="auth"
          isTestMode={isTestMode}
          showBackground={false}
          transparentBackground
          backdropColor="brand"
          transitionKey="google-auth-completing"
        >
          <MobileGoogleAuthLoading />
        </GatewayShell>
      );
    } else if (shouldWaitForTutorialProfileSave) {
      gateway = (
        <GatewayShell
          centered
          flowButtonSound="auth"
          isTestMode={isTestMode}
          showBackground={false}
          transparentBackground
          backdropColor="brand"
          transitionKey="tutorial-profile-save"
        >
          <MobileGoogleAuthLoading />
        </GatewayShell>
      );
    } else if (isMobilePasswordRecoveryPath) {
      gateway = (
        <GatewayShell
          centered
          flowButtonSound="auth"
          isTestMode={isTestMode}
          showBackground={false}
          transparentBackground
          transitionKey="mobile-password-recovery"
        >
          <MobilePasswordRecoveryLoading />
        </GatewayShell>
      );
    } else if (isMobileResetPasswordPath || isMobilePasswordRecoveryError) {
      gateway = (
        <GatewayShell
          centered
          flowButtonSound="auth"
          isTestMode={isTestMode}
          showBackground={false}
          transparentBackground
          transitionKey="mobile-reset-password"
        >
          <MobileResetPasswordForm
            onBack={() => router.replace(`/?${MOBILE_GATEWAY_LOGIN_PARAM}=1`)}
            onLogin={() => router.replace(`/?${MOBILE_GATEWAY_LOGIN_PARAM}=1`)}
          />
        </GatewayShell>
      );
    } else if (isMobileUpdatePasswordPath) {
      gateway = (
        <GatewayShell
          centered
          flowButtonSound="auth"
          isTestMode={isTestMode}
          showBackground={false}
          transparentBackground
          transitionKey="mobile-update-password"
        >
          <MobileUpdatePasswordForm
            isRecoveryFlow={isRecoveryFlow}
            onBack={() => router.replace(`/?${MOBILE_GATEWAY_LOGIN_PARAM}=1`)}
          />
        </GatewayShell>
      );
    } else if (isSeriousLearnerTestMode) {
      gateway = (
        <GatewayShell
          fullBleed
          isTestMode={isTestMode || isSeriousLearnerTestMode}
          showBackground={false}
          transparentBackground
          transitionKey="serious-learner-offer"
        >
          <MobileSubscriptionOfferScreen
            isClosing={seriousLearnerTestClosing}
            isTestMode={isSeriousLearnerTestMode}
            onContinueFree={handleContinueFree}
          />
        </GatewayShell>
      );
    } else if (!needsOnboarding && shouldRefreshLoginLanguages) {
      gateway = (
        <GatewayShell
          isTestMode={isTestMode}
          centered
          flowButtonSound="auth"
          showBackground={false}
          transparentBackground
          transitionDirection={gatewayTransitionDirection}
          transitionKey="login-language-refresh"
        >
          <MobileOnboardingForm
            countryCode={countryCode}
            mode="login-language-refresh"
            onBack={handleRouteBack}
            onComplete={handleLoginLanguageRefreshComplete}
            reserveMascotHeader
          />
        </GatewayShell>
      );
    } else if (shouldRenderOffer) {
      gateway = (
        <GatewayShell
          fullBleed
          isTestMode={isTestMode}
          showBackground={false}
          transparentBackground
          transitionKey="subscription-offer"
        >
          <MobileSubscriptionOfferScreen
            isClosing={gatewayExitPending}
            onContinueFree={handleContinueFree}
          />
        </GatewayShell>
      );
    } else if (needsAuth && isSessionReady && activeGuestFlowStep === "intro") {
      gateway = (
        <GatewayShell
          fullBleed
          isTestMode={isTestMode}
          showBackground={false}
          transitionDirection={gatewayTransitionDirection}
          transitionKey="mobile-intro"
        >
          <MobileIntroScreen onStartLearning={handleStartLearning} onLogin={handleIntroLogin} />
        </GatewayShell>
      );
    } else if (needsAuth && isSessionReady && activeGuestFlowStep === "onboarding") {
      gateway = (
        <GatewayShell
          centered
          flowButtonSound="auth"
          isTestMode={isTestMode}
          showBackground={false}
          transparentBackground
          transitionDirection={gatewayTransitionDirection}
          transitionKey="pre-auth-onboarding"
        >
          <MobileOnboardingForm
            countryCode={countryCode}
            mode="pre-auth"
            initialStep={authOnboardingPreferences ? "picture" : "native"}
            initialPreferences={authOnboardingPreferences ?? undefined}
            onBack={handlePreAuthOnboardingBack}
            onComplete={handlePreAuthOnboardingComplete}
            reserveMascotHeader
          />
        </GatewayShell>
      );
    } else if (isIosTestMode && !hasChosenWeb && !isMobileTutorialAuthReturn) {
      gateway = (
      <GatewayShell isTestMode={isTestMode} transitionKey="app-choice">
        <MobileAppChoiceScreen
          forceApple
          onContinueOnWeb={handleContinueOnWeb}
        />
      </GatewayShell>
      );
    } else if (needsOnboarding) {
      gateway = (
      <GatewayShell
        isTestMode={isTestMode}
        centered
        flowButtonSound="auth"
        showBackground={false}
        transparentBackground
        transitionDirection={gatewayTransitionDirection}
        transitionKey="onboarding"
      >
        <MobileOnboardingForm
          countryCode={countryCode}
          onBack={handleRouteBack}
          onComplete={handleOnboardingComplete}
          reserveMascotHeader
        />
      </GatewayShell>
      );
    } else if (!isInstalled && !hasChosenWeb && !isMobileTutorialAuthReturn) {
      gateway = (
      <GatewayShell isTestMode={isTestMode} transitionKey="app-choice">
        <MobileAppChoiceScreen onContinueOnWeb={handleContinueOnWeb} />
      </GatewayShell>
      );
    } else if (needsAuth && isSessionReady) {
      gateway = (
        <GatewayShell
          isTestMode={isTestMode}
          centered
          flowButtonSound="auth"
          showBackground={false}
          transparentBackground
          transitionDirection={gatewayTransitionDirection}
          transitionKey={`auth-${mobileAuthMode}`}
        >
          <MobileAuthScreen
            mode={mobileAuthMode}
            nextPath={mobileAuthNextPath}
            learningLanguageCode={learningLanguageCode}
            onBack={handleAuthBack}
            onRequestRegistration={preAuthPreferences ? undefined : handleRegistrationRequest}
            onModeChange={handleAuthModeChange}
          />
        </GatewayShell>
      );
    }
  }

  const hasGatewayDestination = gateway !== null;
  useEffect(() => {
    if (mascotTransitionPhase !== "covered" || hasGatewayDestination) return;

    const destinationReadyTimer = window.setTimeout(() => {
      if (mascotTransitionPhaseRef.current !== "covered") return;
      mascotTransitionPhaseRef.current = "revealing";
      setMascotTransitionPhase("revealing");
      mascotTransitionTimerRef.current = window.setTimeout(() => {
        if (mascotTransitionPhaseRef.current !== "revealing") return;
        mascotTransitionPhaseRef.current = null;
        setMascotTransitionPhase(null);
        mascotTransitionTimerRef.current = null;
      }, 700);
    }, 50);

    return () => window.clearTimeout(destinationReadyTimer);
  }, [hasGatewayDestination, mascotTransitionPhase]);

  const shouldKeepIntroBackground = Boolean(
    gateway &&
    !isPublicMobilePath &&
    !isRankUpTestMode &&
    !isSeriousLearnerTestMode &&
    !shouldRenderOffer &&
    (
      needsAuth ||
      needsOnboarding ||
      isForcedMobileLogin ||
      logoutLoginRequested ||
      shouldRefreshLoginLanguages ||
      isMobileResetPasswordPath ||
      isMobileUpdatePasswordPath ||
      isMobilePasswordRecoveryPath ||
      isMobilePasswordRecoveryError
    ),
  );

  return (
    <>
      {shouldKeepIntroBackground ? (
        <MobileIntroScreen
          backgroundOnly
          keepOrangeBackground={keepOrangeIntroBackground || shouldKeepIntroBackground}
          onStartLearning={() => undefined}
          onLogin={() => undefined}
        />
      ) : null}
      <GatewayPresence
        gateway={gateway as ReactElement<GatewayShellProps> | null}
        isInert={mascotTransitionPhase !== null}
        onTransitionCommit={handleMascotDestinationReady}
      />
      {mascotTransitionPhase ? (
        <MobileAuthMascotTransition
          phase={mascotTransitionPhase}
          onCoverComplete={handleMascotCoverComplete}
          onRevealComplete={finishMascotTransition}
        />
      ) : null}
      {isPublicMobilePath || isNativeShell || isForcedMobileLogin || bootstrapPhase === "hidden" ? null : (
        <MobileGatewayBootstrap phase={bootstrapPhase} />
      )}
    </>
  );
}
