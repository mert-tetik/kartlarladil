import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileAuthGateway } from "@/features/auth/components/mobile-auth-gateway";
import { GATEWAY_FLOW_EXIT_DURATION_MS } from "@/features/auth/components/gateway-flow-transition";
import { SERIOUS_LEARNER_EXIT_UNMOUNT_DELAY_MS } from "@/features/auth/serious-learner-animation";
import { consumeSkippedRouteTransition } from "@/lib/route-transition";

const mocks = vi.hoisted(() => ({
  activateTutorial: vi.fn(),
  deactivateTutorial: vi.fn(),
  resetTutorial: vi.fn(),
  clearUser: vi.fn(),
  completeOnboardingAction: vi.fn(),
  authUser: { profile: { onboardingCompleted: true } } as { profile: { onboardingCompleted: boolean } } | null,
  isSessionReady: true,
  pathname: "/",
  effectivePlan: "free" as "free" | "basic" | null,
  isEntitlementsLoading: false,
  router: {
    refresh: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
  },
}));

function mockGoogleAuthExitAnimationStyles() {
  vi.spyOn(window, "getComputedStyle").mockImplementation(() => ({
    animationName: "gateway-flow-item-exit",
    animationDuration: `${GATEWAY_FLOW_EXIT_DURATION_MS}ms`,
    animationDelay: "0s",
  }) as CSSStyleDeclaration);
}

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => mocks.router,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("next/image", () => ({
  default: () => null,
}));

vi.mock("@/features/auth/auth-client", () => ({
  useAuthSession: () => ({
    user: mocks.authUser,
    isSessionReady: mocks.isSessionReady,
    refreshProfile: vi.fn().mockResolvedValue(undefined),
    updateProfileField: vi.fn(),
    clearUser: mocks.clearUser,
  }),
}));

vi.mock("@/features/auth/actions", () => ({
  completeOnboardingAction: mocks.completeOnboardingAction,
}));

vi.mock("@/features/subscriptions/subscription-client", () => ({
  useSubscription: () => ({
    entitlements: mocks.effectivePlan ? { effectivePlan: mocks.effectivePlan } : null,
    isLoading: mocks.isEntitlementsLoading,
    error: null,
    refreshEntitlements: vi.fn(),
  }),
}));

vi.mock("@/features/tutorial/tutorial-store", () => ({
  useTutorialStore: (select: (state: Record<string, () => void>) => unknown) =>
    select({
      activate: mocks.activateTutorial,
      deactivate: mocks.deactivateTutorial,
      reset: mocks.resetTutorial,
    }),
}));

vi.mock("@/features/install-app/twa-mode", () => ({
  initTwaModeStore: vi.fn(),
  isInstalledApp: () => true,
  isIosMobileTestMode: () => false,
  isMobileTestMode: () => false,
}));

vi.mock("@/features/auth/mobile-gateway-bootstrap", () => ({
  shouldKeepMobileGatewayBootstrapVisible: () => false,
}));

vi.mock("@/features/auth/components/mobile-onboarding-form", () => ({
  MobileOnboardingForm: ({
    mode,
    initialStep,
    initialPreferences,
    onComplete,
    onBack,
  }: {
    mode?: "initial" | "login-language-refresh" | "pre-auth";
    initialStep?: "native" | "learning" | "picture";
    initialPreferences?: { preferredUiLocale: "tr"; preferredLanguageCode: "en"; profilePictureIndex: number };
    onComplete?: (preferences?: { preferredUiLocale: "tr"; preferredLanguageCode: "en"; profilePictureIndex: number }) => void;
    onBack?: () => void;
  }) => (
    <div data-gateway-flow-screen-exit>
      <h2 data-gateway-flow-item data-gateway-flow-order="0">Native language</h2>
      <div data-gateway-flow-item data-gateway-flow-order="1">Language choices</div>
      <button type="button" data-testid="mobile-onboarding-back" onClick={onBack}>Back</button>
      <button
        data-gateway-flow-item
        data-gateway-flow-order="2"
        data-testid="mobile-login-language-refresh"
        data-onboarding-mode={mode ?? "initial"}
        data-initial-step={initialStep ?? "native"}
        data-initial-ui-locale={initialPreferences?.preferredUiLocale}
        data-initial-learning-language={initialPreferences?.preferredLanguageCode}
        data-initial-profile-picture-index={initialPreferences?.profilePictureIndex}
        onClick={() => onComplete?.(mode === "pre-auth"
          ? { preferredUiLocale: "tr", preferredLanguageCode: "en", profilePictureIndex: 4 }
          : undefined)}
        type="button"
      >
        Complete language choices
      </button>
    </div>
  ),
}));

vi.mock("@/features/auth/components/mobile-subscription-offer-screen", () => ({
  MobileSubscriptionOfferScreen: ({
    isClosing,
    onContinueFree,
  }: {
    isClosing?: boolean;
    onContinueFree: () => void;
  }) => (
    <button
      className={isClosing ? "serious-learner-offer--closing" : undefined}
      data-testid="mobile-subscription-offer"
      onClick={onContinueFree}
      type="button"
    >
      Continue free
    </button>
  ),
}));

vi.mock("@/features/auth/components/mobile-app-choice-screen", () => ({
  MobileAppChoiceScreen: () => <div data-testid="mobile-app-choice" />,
}));

vi.mock("@/features/auth/components/mobile-auth-screen", () => ({
  MobileAuthScreen: ({ nextPath, mode, learningLanguageCode, onRequestRegistration, onBack }: {
    nextPath?: string;
    mode?: string;
    learningLanguageCode?: string;
    onRequestRegistration?: () => void;
    onBack?: () => void;
  }) => (
    <div data-gateway-flow-screen-exit data-testid="mobile-auth-screen" data-next-path={nextPath} data-mode={mode} data-learning-language-code={learningLanguageCode}>
      {onBack ? <button type="button" data-testid="mobile-auth-back" onClick={onBack}>Back</button> : null}
      {onRequestRegistration ? (
        <button type="button" data-testid="request-registration" onClick={onRequestRegistration}>
          Register
        </button>
      ) : null}
    </div>
  ),
}));

vi.mock("@/features/auth/components/mobile-intro-screen", () => ({
  MobileIntroScreen: ({
    onStartLearning,
    onLogin,
    backgroundOnly,
    keepOrangeBackground,
  }: {
    onStartLearning: () => void;
    onLogin: () => void;
    backgroundOnly?: boolean;
    keepOrangeBackground?: boolean;
  }) => backgroundOnly ? (
    <div
      data-mobile-intro-background
      className={keepOrangeBackground ? "bg-[#f76808]" : "bg-[#FCF3DD]"}
    />
  ) : (
    <div data-gateway-flow-screen-exit data-testid="mobile-intro-screen">
      <button type="button" onClick={onStartLearning}>Start learning</button>
      <button type="button" onClick={onLogin}>Log in</button>
    </div>
  ),
}));

async function finishMascotTransition() {
  const fill = await waitFor(() => {
    const element = document.querySelector("[data-auth-mascot-wipe-fill]");
    expect(element).not.toBeNull();
    return element as Element;
  });
  fireEvent.animationEnd(fill, { animationName: "mobile-auth-mascot-wipe-cover" });

  await waitFor(() => {
    expect(document.querySelector("[data-auth-mascot-transition]")).toHaveAttribute(
      "data-phase",
      "covered",
    );
    expect(document.querySelector(".gateway-flow-transition")).toHaveAttribute(
      "data-gateway-flow-phase",
      "exit",
    );
  });

  const exitingScreen = document.querySelector("[data-gateway-flow-screen-exit]");
  if (exitingScreen) {
    fireEvent.animationEnd(exitingScreen, { animationName: "gateway-flow-item-exit" });
  }

  await waitFor(() => {
    expect(document.querySelector("[data-auth-mascot-transition]")).toHaveAttribute(
      "data-phase",
      "revealing",
    );
  });

  fireEvent.animationEnd(document.querySelector("[data-auth-mascot-transition]")!, {
    animationName: "mobile-auth-mascot-wipe-fade",
  });
  await waitFor(() => {
    expect(document.querySelector("[data-auth-mascot-transition]")).not.toBeInTheDocument();
  });
}

async function finishReverseMascotTransition() {
  const transition = await waitFor(() => {
    const element = document.querySelector<HTMLElement>("[data-auth-mascot-transition]");
    expect(element).not.toBeNull();
    expect(element).toHaveAttribute("data-phase", "reverse-covering");
    return element as HTMLElement;
  });
  const flow = document.querySelector<HTMLElement>(".gateway-flow-transition");
  expect(flow).toHaveAttribute("data-gateway-flow-direction", "backward");

  const exitingScreen = flow?.querySelector<HTMLElement>("[data-gateway-flow-screen-exit]");
  if (exitingScreen) {
    fireEvent.animationEnd(exitingScreen, { animationName: "gateway-flow-item-enter" });
  }

  await waitFor(() => {
    expect(transition).toHaveAttribute("data-phase", "reverse-revealing");
  });
  fireEvent.animationEnd(document.querySelector("[data-auth-mascot-wipe-fill]")!, {
    animationName: "mobile-auth-mascot-wipe-cover",
  });
  await waitFor(() => {
    expect(document.querySelector("[data-auth-mascot-transition]")).not.toBeInTheDocument();
  });
}

async function finishGatewayFlowTransition(direction: "forward" | "backward") {
  const transition = await waitFor(() => {
    const element = document.querySelector<HTMLElement>(".gateway-flow-transition");
    expect(element).toHaveAttribute("data-gateway-flow-phase", "exit");
    expect(element).toHaveAttribute("data-gateway-flow-direction", direction);
    return element as HTMLElement;
  });
  const exitingScreen = transition.querySelector<HTMLElement>("[data-gateway-flow-screen-exit]");
  if (exitingScreen) {
    fireEvent.animationEnd(exitingScreen, {
      animationName: direction === "backward" ? "gateway-flow-item-enter" : "gateway-flow-item-exit",
    });
  }
  await waitFor(() => expect(transition).toHaveAttribute("data-gateway-flow-phase", "enter"));
}

vi.mock("@/features/auth/components/mobile-google-auth-loading", () => ({
  MobileGoogleAuthLoading: () => (
    <div
      data-gateway-flow-screen
      data-gateway-flow-screen-exit
      data-testid="mobile-google-auth-loading"
    />
  ),
}));

describe("MobileAuthGateway login and onboarding flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.completeOnboardingAction.mockResolvedValue({ status: "success", message: "" });
    mocks.router.replace.mockImplementation((href) => {
      window.history.replaceState({}, "", String(href));
    });
    window.sessionStorage.clear();
    mocks.authUser = { profile: { onboardingCompleted: true } };
    mocks.isSessionReady = true;
    mocks.pathname = "/";
    mocks.effectivePlan = "free";
    mocks.isEntitlementsLoading = false;
    window.history.replaceState({}, "", "/?mobileLanguageRefresh=1&showOffer=1");
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 390,
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/");
  });

  it("skips the subscription offer after login language refresh and starts the tutorial", async () => {
    const user = userEvent.setup();
    render(<MobileAuthGateway countryCode="US" />);

    const languageRefresh = await screen.findByTestId("mobile-login-language-refresh");
    expect(languageRefresh).toHaveAttribute("data-onboarding-mode", "login-language-refresh");
    expect(screen.queryByTestId("mobile-subscription-offer")).not.toBeInTheDocument();

    await user.click(languageRefresh);

    await waitFor(() => expect(mocks.activateTutorial).toHaveBeenCalledOnce());
    expect(screen.queryByTestId("mobile-subscription-offer")).not.toBeInTheDocument();
    expect(window.location.search).toBe("");
    expect(mocks.router.replace).not.toHaveBeenCalled();
    expect(mocks.resetTutorial).toHaveBeenCalledOnce();
    expect(window.location.pathname).toBe("/");
    expect(mocks.router.replace).not.toHaveBeenCalled();
    expect(screen.queryByTestId("mobile-auth-screen")).not.toBeInTheDocument();
  });

  it("starts the tutorial immediately after login even while entitlements are unresolved", async () => {
    const user = userEvent.setup();
    mocks.effectivePlan = null;
    mocks.isEntitlementsLoading = true;
    window.history.replaceState({}, "", "/?mobileLanguageRefresh=1&showOffer=1");
    const view = render(<MobileAuthGateway countryCode="US" />);

    await user.click(await screen.findByTestId("mobile-login-language-refresh"));

    await waitFor(() => expect(mocks.activateTutorial).toHaveBeenCalledOnce());
    expect(screen.queryByTestId("mobile-subscription-offer")).not.toBeInTheDocument();
    expect(mocks.router.replace).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");

    mocks.effectivePlan = "free";
    mocks.isEntitlementsLoading = false;
    view.rerender(<MobileAuthGateway countryCode="US" />);

    expect(screen.queryByTestId("mobile-subscription-offer")).not.toBeInTheDocument();
  });

  it("starts the tutorial when onboarding completes before subscription data arrives", async () => {
    const user = userEvent.setup();
    mocks.authUser = { profile: { onboardingCompleted: false } };
    mocks.effectivePlan = null;
    mocks.isEntitlementsLoading = true;
    window.history.replaceState({}, "", "/");

    render(<MobileAuthGateway countryCode="US" />);

    await user.click(await screen.findByTestId("mobile-login-language-refresh"));

    await waitFor(() => expect(mocks.activateTutorial).toHaveBeenCalledOnce());
    expect(screen.queryByTestId("mobile-subscription-offer")).not.toBeInTheDocument();
    expect(mocks.router.replace).not.toHaveBeenCalled();
  });

  it("starts the tutorial for a known paid user without the subscription offer", async () => {
    const user = userEvent.setup();
    mocks.effectivePlan = "basic";
    window.history.replaceState({}, "", "/?mobileLanguageRefresh=1&showOffer=1");

    render(<MobileAuthGateway countryCode="US" />);

    await user.click(await screen.findByTestId("mobile-login-language-refresh"));

    await waitFor(() => expect(mocks.activateTutorial).toHaveBeenCalledOnce());
    expect(screen.queryByTestId("mobile-subscription-offer")).not.toBeInTheDocument();
    expect(window.location.search).toBe("");
    expect(mocks.router.replace).not.toHaveBeenCalled();
  });

  it("does not show the serious-learner offer later without a login-flow trigger", () => {
    window.history.replaceState({}, "", "/");

    render(<MobileAuthGateway countryCode="US" />);

    expect(screen.queryByTestId("mobile-subscription-offer")).not.toBeInTheDocument();
  });

  it("shows intro, then pre-auth onboarding, then carries its selections into login", async () => {
    const user = userEvent.setup();
    mocks.authUser = null;
    window.history.replaceState({}, "", "/");
    render(<MobileAuthGateway countryCode="TR" />);

    expect(await screen.findByTestId("mobile-intro-screen")).toBeInTheDocument();
    expect(screen.queryByTestId("mobile-auth-screen")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Start learning" }));
    expect(document.querySelector("[data-mobile-intro-background]")).toHaveClass("bg-[#f76808]");
    expect(screen.queryByTestId("mobile-login-language-refresh")).not.toBeInTheDocument();
    await finishMascotTransition();
    expect(await screen.findByTestId("mobile-login-language-refresh")).toHaveAttribute(
      "data-onboarding-mode",
      "pre-auth",
    );
    const onboardingGateway = document.querySelector<HTMLElement>("[data-mobile-auth-gateway]");
    expect(onboardingGateway).toHaveAttribute("data-gateway-shell-opaque", "false");
    expect(onboardingGateway).toHaveAttribute("data-auth-mascot-layout", "true");
    expect(onboardingGateway?.querySelector("[data-auth-mascot-header]")).toBeInTheDocument();
    expect(onboardingGateway?.querySelector("[data-intro-eyes-frame]")).toBeInTheDocument();
    expect(onboardingGateway?.querySelector(".max-h-full.overflow-y-auto")).toHaveClass("pb-3");
    expect(document.querySelector("[data-mobile-intro-background]")).toHaveClass("bg-[#f76808]");

    await user.click(screen.getByTestId("mobile-login-language-refresh"));
    const authScreen = await screen.findByTestId("mobile-auth-screen");
    expect(authScreen).toHaveAttribute(
      "data-next-path",
      "/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=4",
    );
    expect(authScreen).toHaveAttribute("data-learning-language-code", "en");
    expect(document.querySelector("[data-mobile-intro-background]")).toHaveClass("bg-[#f76808]");

    await user.click(screen.getByTestId("mobile-auth-back"));
    await finishGatewayFlowTransition("backward");
    const restoredOnboarding = await screen.findByTestId("mobile-login-language-refresh");
    expect(restoredOnboarding).toHaveAttribute("data-initial-step", "picture");
    expect(restoredOnboarding).toHaveAttribute("data-initial-ui-locale", "tr");
    expect(restoredOnboarding).toHaveAttribute("data-initial-learning-language", "en");
    expect(restoredOnboarding).toHaveAttribute("data-initial-profile-picture-index", "4");
  });

  it("returns from the first pre-auth onboarding step to the intro screen", async () => {
    const user = userEvent.setup();
    mocks.authUser = null;
    window.history.replaceState({}, "", "/");
    render(<MobileAuthGateway countryCode="TR" />);

    await user.click(await screen.findByRole("button", { name: "Start learning" }));
    await finishMascotTransition();
    await user.click(screen.getByTestId("mobile-onboarding-back"));
    await finishReverseMascotTransition();

    expect(await screen.findByTestId("mobile-intro-screen")).toBeInTheDocument();
  });

  it("uses the shared onboarding transition when opening login from intro", async () => {
    mocks.authUser = null;
    window.history.replaceState({}, "", "/");
    render(<MobileAuthGateway countryCode="TR" />);

    fireEvent.click(await screen.findByRole("button", { name: "Log in" }));

    expect(document.querySelector(".gateway-flow-transition")).toHaveAttribute(
      "data-gateway-flow-phase",
      "exit",
    );
    expect(document.querySelector(".gateway-flow-transition")).toHaveAttribute(
      "data-gateway-flow-direction",
      "forward",
    );
    expect(document.querySelector("[data-auth-mascot-transition]")).not.toBeInTheDocument();
    expect(await screen.findByTestId("mobile-auth-screen")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-mobile-intro-background]")).toHaveLength(1);
  });

  it("lets returning users open login directly from the intro", async () => {
    const user = userEvent.setup();
    mocks.authUser = null;
    window.history.replaceState({}, "", "/");
    render(<MobileAuthGateway countryCode="TR" />);

    await user.click(await screen.findByRole("button", { name: "Log in" }));
    expect(await screen.findByTestId("mobile-auth-screen")).toHaveAttribute(
      "data-next-path",
      "/?mobileTutorial=1",
    );
    expect(screen.queryByTestId("mobile-login-language-refresh")).not.toBeInTheDocument();
  });

  it("routes new email registration through onboarding before opening the sign-up form", async () => {
    const user = userEvent.setup();
    mocks.authUser = null;
    window.history.replaceState({}, "", "/");
    render(<MobileAuthGateway countryCode="TR" />);

    await user.click(await screen.findByRole("button", { name: "Log in" }));
    await user.click(await screen.findByTestId("request-registration"));
    await finishGatewayFlowTransition("forward");
    expect(await screen.findByTestId("mobile-login-language-refresh")).toHaveAttribute(
      "data-onboarding-mode",
      "pre-auth",
    );
    await user.click(screen.getByTestId("mobile-login-language-refresh"));

    expect(await screen.findByTestId("mobile-auth-screen")).toHaveAttribute("data-mode", "email-register");
    expect(screen.getByTestId("mobile-auth-screen")).toHaveAttribute(
      "data-next-path",
      "/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=4",
    );
  });

  it("resumes the tutorial directly when a completed account returns from auth", async () => {
    window.history.replaceState({}, "", "/?mobileTutorial=1");
    render(<MobileAuthGateway countryCode="TR" />);

    await waitFor(() => expect(mocks.activateTutorial).toHaveBeenCalledOnce());
    expect(screen.queryByTestId("mobile-subscription-offer")).not.toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("saves pre-auth onboarding selections after auth, then starts the tutorial", async () => {
    mocks.authUser = { profile: { onboardingCompleted: false } };
    mocks.completeOnboardingAction.mockResolvedValueOnce({ status: "success", message: "" });
    window.history.replaceState(
      {},
      "",
      "/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=4",
    );
    render(<MobileAuthGateway countryCode="TR" />);

    await waitFor(() => expect(mocks.completeOnboardingAction).toHaveBeenCalledOnce());
    await waitFor(() => expect(mocks.activateTutorial).toHaveBeenCalledOnce());
    const submittedForm = mocks.completeOnboardingAction.mock.calls[0][1] as FormData;
    expect(submittedForm.get("preferredUiLocale")).toBe("tr");
    expect(submittedForm.get("preferredLanguageCode")).toBe("en");
    expect(submittedForm.get("profilePictureIndex")).toBe("4");
    expect(submittedForm.get("skipRedirect")).toBe("on");
    expect(screen.queryByTestId("mobile-subscription-offer")).not.toBeInTheDocument();
  });

  it("plays the shared serious-learner exit animation in visual-test mode before reopening", () => {
    vi.useFakeTimers();
    window.history.replaceState({}, "", "/?serious-learner-test=1");

    render(<MobileAuthGateway countryCode="US" />);

    const offer = screen.getByTestId("mobile-subscription-offer");
    expect(offer.closest("[data-mobile-auth-gateway]")).toHaveClass("bg-transparent", "z-[220]");
    fireEvent.click(offer);

    expect(offer).toHaveClass("serious-learner-offer--closing");
    act(() => {
      vi.advanceTimersByTime(SERIOUS_LEARNER_EXIT_UNMOUNT_DELAY_MS - 1);
    });
    expect(offer).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId("mobile-subscription-offer")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(screen.queryByTestId("mobile-subscription-offer")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByTestId("mobile-subscription-offer")).toBeInTheDocument();
  });

  it("skips the landing entrance when the auth gateway exits to the home route", async () => {
    const user = userEvent.setup();
    mocks.pathname = "/login";
    window.history.replaceState({}, "", "/login?showOffer=1");
    render(<MobileAuthGateway countryCode="US" />);

    await user.click(await screen.findByTestId("mobile-subscription-offer"));
    await waitFor(
      () => expect(mocks.router.replace).toHaveBeenCalledWith("/"),
      { timeout: SERIOUS_LEARNER_EXIT_UNMOUNT_DELAY_MS + 500 },
    );

    expect(consumeSkippedRouteTransition("/")).toBe(true);
  });

  it("opens the mobile login screen when the logout redirect marker is present", async () => {
    mocks.authUser = null;
    window.history.replaceState({}, "", "/?mobile-gateway-login=1");

    render(<MobileAuthGateway countryCode="US" />);

    expect(await screen.findByTestId("mobile-auth-screen")).toBeInTheDocument();
    const authGateway = document.querySelector<HTMLElement>("[data-mobile-auth-gateway]");
    expect(authGateway).toHaveAttribute("data-gateway-shell-opaque", "false");
    expect(authGateway).toHaveAttribute("data-auth-mascot-layout", "true");
    expect(authGateway?.querySelector("[data-auth-content-below-mascot='true']")).toBeInTheDocument();
    expect(authGateway?.querySelector("[data-auth-mascot-header]")).toBeInTheDocument();
    expect(authGateway?.querySelector("[data-intro-eyes-frame]")).toBeInTheDocument();
    expect(authGateway?.querySelector("[data-auth-mascot-circle]")).not.toBeInTheDocument();
    expect(document.querySelectorAll("[data-mobile-intro-background]")).toHaveLength(1);
    expect(document.querySelector("[data-mobile-intro-background]")).toHaveClass("bg-[#f76808]");
    expect(screen.queryByTestId("mobile-app-choice")).not.toBeInTheDocument();
  });

  it("keeps the orange intro background on a direct login URL and routes back to the intro", async () => {
    const user = userEvent.setup();
    mocks.authUser = null;
    mocks.pathname = "/login";
    window.history.replaceState({}, "", "/login");
    render(<MobileAuthGateway countryCode="US" />);

    expect(await screen.findByTestId("mobile-auth-screen")).toBeInTheDocument();
    expect(document.querySelector("[data-auth-content-below-mascot='true']")).toBeInTheDocument();
    expect(document.querySelector("[data-mobile-intro-background]")).toHaveClass("bg-[#f76808]");

    mocks.router.replace.mockImplementationOnce((href) => {
      const nextUrl = new URL(String(href), window.location.origin);
      window.history.replaceState({}, "", nextUrl);
      mocks.pathname = nextUrl.pathname;
    });
    await user.click(screen.getByTestId("mobile-auth-back"));
    await finishGatewayFlowTransition("backward");

    expect(mocks.router.replace).toHaveBeenCalledWith("/");
  });

  it("keeps the auth screen transparent and removes it immediately after login", () => {
    vi.useFakeTimers();
    mocks.authUser = null;
    window.history.replaceState({}, "", "/?mobile-gateway-login=1");
    const view = render(<MobileAuthGateway countryCode="US" />);

    expect(screen.getByTestId("mobile-auth-screen")).toBeInTheDocument();
    const gateway = document.querySelector<HTMLElement>("[data-mobile-auth-gateway]");
    expect(gateway).toHaveAttribute("data-gateway-shell-opaque", "false");

    mocks.authUser = { profile: { onboardingCompleted: true } };
    view.rerender(<MobileAuthGateway countryCode="US" />);

    expect(document.querySelector("[data-mobile-auth-gateway]")).not.toBeInTheDocument();
  });

  it("does not let a stale logout marker override an authenticated user", async () => {
    window.history.replaceState({}, "", "/?mobile-gateway-login=1");
    mocks.authUser = { profile: { onboardingCompleted: false } };

    render(<MobileAuthGateway countryCode="US" />);

    expect(await screen.findByTestId("mobile-login-language-refresh")).toHaveAttribute(
      "data-onboarding-mode",
      "initial",
    );
    expect(screen.queryByTestId("mobile-auth-screen")).not.toBeInTheDocument();
    await waitFor(
      () => expect(window.location.search).toBe(""),
      { timeout: SERIOUS_LEARNER_EXIT_UNMOUNT_DELAY_MS + 500 },
    );
    expect(mocks.router.replace).not.toHaveBeenCalled();
  });

  it("does not render the auth gateway for a completed authenticated user with a stale marker", async () => {
    window.history.replaceState({}, "", "/?mobile-gateway-login=1");

    render(<MobileAuthGateway countryCode="US" />);

    await waitFor(() => expect(window.location.search).toBe(""));
    expect(mocks.router.replace).not.toHaveBeenCalled();
    expect(screen.queryByTestId("mobile-auth-screen")).not.toBeInTheDocument();
    expect(screen.queryByTestId("mobile-login-language-refresh")).not.toBeInTheDocument();
    expect(screen.queryByTestId("mobile-subscription-offer")).not.toBeInTheDocument();
  });

  it("keeps the OAuth callback loader above the stale logout marker", async () => {
    mocks.authUser = null;
    window.history.replaceState({}, "", "/?mobile-gateway-login=1");
    window.sessionStorage.setItem("foxiesdeck:google-auth-pending", String(Date.now()));

    render(<MobileAuthGateway countryCode="US" />);

    expect(await screen.findByTestId("mobile-google-auth-loading")).toBeInTheDocument();
    expect(screen.queryByTestId("mobile-auth-screen")).not.toBeInTheDocument();
  });

  it("removes the verification screen and its entire intro background before showing the tutorial", async () => {
    mocks.authUser = null;
    mocks.isSessionReady = false;
    window.history.replaceState({}, "", "/?mobileTutorial=1");
    window.sessionStorage.setItem("foxiesdeck:google-auth-pending", String(Date.now()));

    const view = render(<MobileAuthGateway countryCode="US" />);
    expect(await screen.findByTestId("mobile-google-auth-loading")).toBeInTheDocument();
    expect(document.querySelector("[data-mobile-intro-background]")).not.toBeNull();

    mocks.authUser = { profile: { onboardingCompleted: true } };
    mocks.isSessionReady = true;
    view.rerender(<MobileAuthGateway countryCode="US" />);

    await waitFor(() => expect(mocks.activateTutorial).toHaveBeenCalledOnce());
    expect(screen.queryByTestId("mobile-google-auth-loading")).not.toBeInTheDocument();
    expect(document.querySelector("[data-mobile-auth-gateway]")).toBeNull();
    expect(document.querySelector("[data-mobile-intro-background]")).toBeNull();
    expect(document.querySelector("[data-auth-mascot-transition]")).toBeNull();
  });

  it("waits for session restoration before showing login over a stale logout marker", async () => {
    window.history.replaceState({}, "", "/?mobile-gateway-login=1");
    mocks.authUser = null;
    mocks.isSessionReady = false;

    const view = render(<MobileAuthGateway countryCode="US" />);

    expect(await screen.findByTestId("mobile-google-auth-loading")).toBeInTheDocument();
    expect(screen.queryByTestId("mobile-auth-screen")).not.toBeInTheDocument();

    mocks.authUser = { profile: { onboardingCompleted: false } };
    mocks.isSessionReady = true;
    view.rerender(<MobileAuthGateway countryCode="US" />);

    expect(await screen.findByTestId("mobile-login-language-refresh")).toHaveAttribute(
      "data-onboarding-mode",
      "initial",
    );
    expect(screen.queryByTestId("mobile-auth-screen")).not.toBeInTheDocument();
  });

  it("waits for the Google verification scale-out to finish before staging onboarding from top to bottom", () => {
    vi.useFakeTimers();
    mockGoogleAuthExitAnimationStyles();
    mocks.authUser = null;
    mocks.isSessionReady = false;
    window.history.replaceState({}, "", "/");
    window.sessionStorage.setItem("foxiesdeck:google-auth-pending", String(Date.now()));

    const view = render(<MobileAuthGateway countryCode="US" />);
    const verificationScreen = screen.getByTestId("mobile-google-auth-loading");

    mocks.authUser = { profile: { onboardingCompleted: false } };
    mocks.isSessionReady = true;
    view.rerender(<MobileAuthGateway countryCode="US" />);

    const exitingTransition = verificationScreen.closest("[data-gateway-flow-phase]");
    expect(exitingTransition).toHaveAttribute("data-gateway-flow-phase", "exit");
    expect(screen.queryByTestId("mobile-login-language-refresh")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(GATEWAY_FLOW_EXIT_DURATION_MS - 1);
    });
    expect(verificationScreen).toBeInTheDocument();
    expect(screen.queryByTestId("mobile-login-language-refresh")).not.toBeInTheDocument();

    act(() => {
      const animationEndEvent = new Event("animationend", { bubbles: true });
      Object.defineProperty(animationEndEvent, "animationName", {
        value: "gateway-flow-item-exit",
      });
      verificationScreen.dispatchEvent(animationEndEvent);
    });

    const onboardingAction = screen.getByTestId("mobile-login-language-refresh");
    expect(verificationScreen).not.toBeInTheDocument();
    expect(onboardingAction.closest("[data-gateway-flow-phase]")?.querySelectorAll("[data-gateway-flow-item]")).toHaveLength(3);
    expect(
      Array.from(
        onboardingAction.closest("[data-gateway-flow-phase]")?.querySelectorAll<HTMLElement>("[data-gateway-flow-item]") ?? [],
        (item) => item.dataset.gatewayFlowOrder,
      ),
    ).toEqual(["0", "1", "2"]);
  });

  it("falls back to the exit timeout if the browser never dispatches animationend", () => {
    vi.useFakeTimers();
    mockGoogleAuthExitAnimationStyles();
    mocks.authUser = null;
    mocks.isSessionReady = false;
    window.history.replaceState({}, "", "/");
    window.sessionStorage.setItem("foxiesdeck:google-auth-pending", String(Date.now()));

    const view = render(<MobileAuthGateway countryCode="US" />);
    const verificationScreen = screen.getByTestId("mobile-google-auth-loading");

    mocks.authUser = { profile: { onboardingCompleted: false } };
    mocks.isSessionReady = true;
    view.rerender(<MobileAuthGateway countryCode="US" />);

    act(() => {
      vi.advanceTimersByTime(GATEWAY_FLOW_EXIT_DURATION_MS + 100);
    });

    expect(verificationScreen).not.toBeInTheDocument();
    expect(screen.getByTestId("mobile-login-language-refresh")).toBeInTheDocument();
  });

  it("keeps the offer visible while a successful purchase refreshes entitlements during exit", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/?showOffer=1");

    const view = render(<MobileAuthGateway countryCode="US" />);
    await user.click(await screen.findByTestId("mobile-subscription-offer"));

    mocks.effectivePlan = "basic";
    view.rerender(<MobileAuthGateway countryCode="US" />);

    expect(screen.getByTestId("mobile-subscription-offer")).toBeInTheDocument();
    expect(screen.getByTestId("mobile-subscription-offer")).toHaveClass("serious-learner-offer--closing");
    expect(screen.queryByTestId("mobile-auth-screen")).not.toBeInTheDocument();
    await waitFor(
      () => expect(screen.queryByTestId("mobile-subscription-offer")).not.toBeInTheDocument(),
      { timeout: SERIOUS_LEARNER_EXIT_UNMOUNT_DELAY_MS + 500 },
    );
    expect(mocks.router.replace).not.toHaveBeenCalled();
    expect(screen.queryByTestId("mobile-auth-screen")).not.toBeInTheDocument();
  });

  it("does not bounce back to login if the browser session is briefly pending after the free-offer exit", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/?showOffer=1");

    const view = render(<MobileAuthGateway countryCode="US" />);
    await user.click(await screen.findByTestId("mobile-subscription-offer"));

    mocks.authUser = null;
    mocks.isSessionReady = false;
    view.rerender(<MobileAuthGateway countryCode="US" />);

    expect(screen.queryByTestId("mobile-auth-screen")).not.toBeInTheDocument();
    await waitFor(
      () => expect(window.location.search).toBe(""),
      { timeout: SERIOUS_LEARNER_EXIT_UNMOUNT_DELAY_MS + 500 },
    );
    expect(mocks.router.replace).not.toHaveBeenCalled();

    mocks.authUser = { profile: { onboardingCompleted: true } };
    mocks.isSessionReady = true;
    view.rerender(<MobileAuthGateway countryCode="US" />);

    expect(screen.queryByTestId("mobile-auth-screen")).not.toBeInTheDocument();
  });

  it("server-renders the logout login screen before client hydration", () => {
    mocks.authUser = null;
    window.history.replaceState({}, "", "/?mobile-gateway-login=1");
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 1280,
    });

    const html = renderToString(<MobileAuthGateway countryCode="US" />);

    expect(html).toContain("data-mobile-auth-gateway");
    expect(html).toContain('data-testid="mobile-auth-screen"');
    expect(html).not.toContain("data-mobile-gateway-bootstrap");
  });

  it("forces the login screen and clears a stale Google-auth loading state after logout", async () => {
    mocks.authUser = null;
    window.history.replaceState({}, "", "/");
    window.sessionStorage.setItem("foxiesdeck:google-auth-pending", String(Date.now()));

    render(<MobileAuthGateway countryCode="US" />);

    expect(await screen.findByTestId("mobile-google-auth-loading")).toBeInTheDocument();

    window.dispatchEvent(new Event("foxiesdeck:mobile-logout-auth-requested"));

    expect(await screen.findByTestId("mobile-auth-screen")).toBeInTheDocument();
    expect(screen.queryByTestId("mobile-google-auth-loading")).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem("foxiesdeck:google-auth-pending")).toBeNull();
    expect(mocks.deactivateTutorial).toHaveBeenCalled();
    expect(mocks.clearUser).toHaveBeenCalledOnce();
  });
});
