"use client";

import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { LanguageFlagWithBrandOutline } from "@/components/language-flag";
import { useAppMessage } from "@/components/app-message-provider";
import { LANGUAGES } from "@/data/languages";
import { writeLandingCardLanguage } from "@/app/components/landing-card-language";
import type { MobilePreAuthOnboardingPreferences } from "@/features/auth/mobile-auth-paths";
import {
  completeOnboardingAction,
  updateLanguagePreferenceAction,
  updateMobileLoginLanguagePreferencesAction,
} from "@/features/auth/actions";
import { useAuthSession } from "@/features/auth/auth-client";
import { ProfilePictureOptionGrid } from "@/features/auth/components/profile-picture-option-grid";
import { MobileAuthBackButton } from "@/features/auth/components/mobile-auth-back-button";
import {
  GatewayFlowTransition,
  type GatewayFlowDirection,
} from "@/features/auth/components/gateway-flow-transition";
import { AUTH_ACTION_IDLE_STATE } from "@/features/auth/auth-types";
import { FormMessage } from "@/features/auth/components/form-message";
import { SubmitButton } from "@/features/auth/components/submit-button";
import { getOnboardingLanguageDefaults } from "@/features/auth/onboarding-defaults";
import { getLanguageDisplayName } from "@/i18n/labels";
import { useLocale, useT } from "@/i18n/locale-provider";
import { useDetectedLocale } from "@/i18n/use-detected-locale";
import { cn } from "@/lib/utils";
import { sendTwaAnalyticsEvent } from "@/lib/twa-analytics";
import { trackAnalyticsEvent } from "@/lib/analytics-events";
import type { LanguageCode, LocaleCode } from "@/types/domain";

type OnboardingStep = "native" | "learning" | "picture";
type MobileOnboardingMode = "initial" | "login-language-refresh" | "pre-auth";

const TURKEY_LEARNING_LANGUAGE_PRIORITY: LanguageCode[] = [
  "en",
  "ru",
  "es",
  "zh-CN",
  "ko",
  "ja",
  "ar",
];

function getLanguageOrder(firstLanguage: LanguageCode, turkishThird = false) {
  const ordered = [
    ...LANGUAGES.filter((language) => language.code === firstLanguage),
    ...LANGUAGES.filter((language) => language.code !== firstLanguage),
  ];

  if (!turkishThird) {
    return ordered;
  }

  const turkish = ordered.find((language) => language.code === "tr");
  return turkish
    ? [...ordered.filter((language) => language.code !== "tr").slice(0, 2), turkish, ...ordered.filter((language) => language.code !== "tr").slice(2)]
    : ordered;
}

function getLearningLanguageOrder() {
  const prioritized = TURKEY_LEARNING_LANGUAGE_PRIORITY
    .map((code) => LANGUAGES.find((language) => language.code === code))
    .filter((language): language is (typeof LANGUAGES)[number] => Boolean(language));
  const remaining = LANGUAGES.filter(
    (language) => !TURKEY_LEARNING_LANGUAGE_PRIORITY.includes(language.code),
  );

  return [...prioritized, ...remaining];
}

function getDefaultLearningLanguage(nativeLanguage: LanguageCode | LocaleCode): LanguageCode {
  return nativeLanguage === "en" ? "es" : "en";
}

export function MobileOnboardingForm({
  onComplete,
  onBack,
  countryCode,
  mode = "initial",
  reserveMascotHeader = false,
  initialStep = "native",
  initialPreferences,
}: {
  onComplete?: (preferences?: MobilePreAuthOnboardingPreferences) => void;
  onBack?: () => void;
  countryCode: string | null;
  mode?: MobileOnboardingMode;
  reserveMascotHeader?: boolean;
  initialStep?: OnboardingStep;
  initialPreferences?: MobilePreAuthOnboardingPreferences;
}) {
  const t = useT();
  const { locale, setLocale } = useLocale();
  const detectedLocale = useDetectedLocale();
  const { refreshProfile, updateProfileField } = useAuthSession();
  const { showMessage } = useAppMessage();
  const initialDefaults = getOnboardingLanguageDefaults(countryCode, detectedLocale);
  const [step, setStep] = useState<OnboardingStep>(initialStep);
  const [stepTransitionDirection, setStepTransitionDirection] = useState<GatewayFlowDirection>("forward");
  const [displayedStep, setDisplayedStep] = useState<OnboardingStep>(initialStep);
  const [preferredUiLocale, setPreferredUiLocale] = useState<LocaleCode>(
    initialPreferences?.preferredUiLocale ?? initialDefaults.preferredUiLocale,
  );
  const [preferredLanguageCode, setPreferredLanguageCode] = useState<LanguageCode>(
    initialPreferences?.preferredLanguageCode ?? initialDefaults.preferredLanguageCode,
  );
  const [isLoginLanguageSubmitPending, setIsLoginLanguageSubmitPending] = useState(false);
  const [languageOrders, setLanguageOrders] = useState(() => ({
    native: getLanguageOrder(initialPreferences?.preferredUiLocale ?? initialDefaults.preferredUiLocale, true),
    learning: getLearningLanguageOrder(),
  }));
  const [profilePictureIndex, setProfilePictureIndex] = useState(
    initialPreferences?.profilePictureIndex ?? 0,
  );
  const [onboardingState, onboardingFormAction] = useActionState(completeOnboardingAction, AUTH_ACTION_IDLE_STATE);
  const isLoginLanguageRefresh = mode === "login-language-refresh";
  const isPreAuth = mode === "pre-auth";
  const state = isPreAuth ? AUTH_ACTION_IDLE_STATE : onboardingState;
  const formRef = useRef<HTMLFormElement | null>(null);
  const handledSuccessRef = useRef(false);
  const loginLanguageSubmitStartedRef = useRef(false);
  const hasSelectedLanguageRef = useRef(false);
  const hasSelectedLearningLanguageRef = useRef(false);
  const preAuthSubmitStartedRef = useRef(false);

  useEffect(() => {
    if (initialPreferences || countryCode || hasSelectedLanguageRef.current) {
      return;
    }

    const defaults = getOnboardingLanguageDefaults(null, detectedLocale);
    setPreferredUiLocale(defaults.preferredUiLocale);
    setPreferredLanguageCode(defaults.preferredLanguageCode);
    setLanguageOrders({
      native: getLanguageOrder(defaults.preferredUiLocale, true),
      learning: getLearningLanguageOrder(),
    });
  }, [countryCode, detectedLocale, initialPreferences]);

  useEffect(() => {
    if (isPreAuth || state.status !== "success" || handledSuccessRef.current) {
      return;
    }

    handledSuccessRef.current = true;
    if (!isLoginLanguageRefresh) {
      trackAnalyticsEvent("onboarding_completed", {
        onboarding_source: "mobile",
        learning_language: preferredLanguageCode,
        ui_locale: preferredUiLocale,
      });
      sendTwaAnalyticsEvent("fd_onboarding_completed", {
        params: {
          onboarding_source: "mobile",
          learning_language: preferredLanguageCode,
          ui_locale: preferredUiLocale,
        },
      });
    }
    writeLandingCardLanguage(preferredLanguageCode);
    updateProfileField({
      preferredLanguageCode,
      preferredUiLocale,
      preferredTier: "all",
      profilePictureIndex,
      onboardingCompleted: true,
    });
    void refreshProfile();
    onComplete?.();
  }, [
    onComplete,
    preferredLanguageCode,
    preferredUiLocale,
    profilePictureIndex,
    refreshProfile,
    isLoginLanguageRefresh,
    isPreAuth,
    state.status,
    updateProfileField,
  ]);

  function selectNativeLanguage(code: LanguageCode) {
    hasSelectedLanguageRef.current = true;
    setPreferredUiLocale(code);
    // Keep this multi-step flow mounted; the next route refresh happens after
    // the preferences have been submitted and the screen is ready to leave.
    setLocale(code, { refreshServer: false });
    if (!isLoginLanguageRefresh && !isPreAuth) {
      void updateLanguagePreferenceAction({
        field: "preferred_ui_locale",
        value: code,
      }).catch(() => undefined);
    }

    if (!hasSelectedLearningLanguageRef.current || preferredLanguageCode === code) {
      const defaultLearningLanguage = getDefaultLearningLanguage(code);
      setPreferredLanguageCode(defaultLearningLanguage);
      writeLandingCardLanguage(defaultLearningLanguage, { notify: false });
      if (!isLoginLanguageRefresh && !isPreAuth) {
        void updateLanguagePreferenceAction({
          field: "preferred_language_code",
          value: defaultLearningLanguage,
        }).catch(() => undefined);
      }
      setLanguageOrders((current) => ({
        ...current,
        learning: getLearningLanguageOrder(),
      }));
    }
  }

  function selectLearningLanguage(code: LanguageCode) {
    if (code === preferredUiLocale) {
      return;
    }

    hasSelectedLanguageRef.current = true;
    hasSelectedLearningLanguageRef.current = true;
    setPreferredLanguageCode(code);
    writeLandingCardLanguage(code, { notify: false });
    if (!isLoginLanguageRefresh && !isPreAuth) {
      void updateLanguagePreferenceAction({
        field: "preferred_language_code",
        value: code,
      }).catch(() => undefined);
    }
  }

  function advanceLanguageStep() {
    setStepTransitionDirection("forward");
    if (step === "native") {
      setLocale(preferredUiLocale, { refreshServer: false });
      setStep("learning");
      return;
    }

    setStep("picture");
  }

  function goBack() {
    if (step === "native") {
      onBack?.();
      return;
    }

    setStepTransitionDirection("backward");
    setStep((current) => (current === "picture" ? "learning" : "native"));
  }

  function startLoginLanguageRefresh(form: HTMLFormElement) {
    if (loginLanguageSubmitStartedRef.current) {
      return;
    }

    loginLanguageSubmitStartedRef.current = true;
    setIsLoginLanguageSubmitPending(true);
    const formData = new FormData(form);

    // These preferences are already stored locally; update the in-memory profile and continue
    // without waiting for the profile write to round-trip to Supabase.
    setLocale(preferredUiLocale, { refreshServer: false });
    writeLandingCardLanguage(preferredLanguageCode);
    updateProfileField({ preferredLanguageCode, preferredUiLocale });
    onComplete?.();

    // Let the gateway render its next screen before starting the network write.
    // The local profile is already updated, so this action is deliberately
    // fire-and-forget from the navigation flow's point of view.
    window.setTimeout(() => {
      let savePromise: ReturnType<typeof updateMobileLoginLanguagePreferencesAction>;
      try {
        savePromise = updateMobileLoginLanguagePreferencesAction(AUTH_ACTION_IDLE_STATE, formData);
      } catch (error) {
        savePromise = Promise.reject(error);
      }

      void savePromise
        .then((result) => {
          if (result.status === "success") {
            void refreshProfile().catch(() => undefined);
            return;
          }

          loginLanguageSubmitStartedRef.current = false;
          setIsLoginLanguageSubmitPending(false);
          showMessage(result.message || t("auth.message.onboardingSaveFailed"), "error");
        })
        .catch(() => {
          loginLanguageSubmitStartedRef.current = false;
          setIsLoginLanguageSubmitPending(false);
          showMessage(t("auth.message.onboardingSaveFailed"), "error");
        });
    }, 0);
  }

  function handleLoginLanguageRefreshSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startLoginLanguageRefresh(event.currentTarget);
  }

  function handlePreAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preAuthSubmitStartedRef.current) return;
    preAuthSubmitStartedRef.current = true;

    setLocale(preferredUiLocale, { refreshServer: false });
    writeLandingCardLanguage(preferredLanguageCode);
    onComplete?.({ preferredUiLocale, preferredLanguageCode, profilePictureIndex });
  }

  const isLanguageStep = step === "native" || step === "learning";
  const isStepTransitioning = step !== displayedStep;
  const heading =
    step === "native"
      ? t("auth.onboarding.nativeLanguageTitle")
      : step === "learning"
        ? t("auth.onboarding.learningLanguageTitle")
        : t("profilePicture.title");
  const orderedLanguages = (step === "native" ? languageOrders.native : languageOrders.learning)
    .filter((language) => step !== "learning" || language.code !== preferredUiLocale);
  const shouldSubmit = displayedStep === "picture" || (isLoginLanguageRefresh && displayedStep === "learning");
  const actionButtonClass = displayedStep === "native"
    ? "bg-emerald-500 text-white hover:bg-emerald-600"
    : displayedStep === "learning"
      ? "bg-blue-500 text-white hover:bg-blue-600"
      : "bg-red-500 text-white hover:bg-red-600";
  const actionDepthClass = displayedStep === "native"
    ? "mobile-primary-action-depth--emerald"
    : displayedStep === "learning"
      ? "mobile-primary-action-depth--blue"
      : "mobile-primary-action-depth--red";
  const actionButtonShapeClass =
    "h-14 w-full rounded-2xl px-5 font-sans text-[22px] font-bold transition-colors duration-[600ms] ease-in-out active:scale-[0.98] disabled:opacity-100";

  return (
    <form
      ref={formRef}
      action={isLoginLanguageRefresh || isPreAuth ? undefined : onboardingFormAction}
      onSubmit={isLoginLanguageRefresh ? handleLoginLanguageRefreshSubmit : isPreAuth ? handlePreAuthSubmit : undefined}
      data-mobile-onboarding-mode={mode}
      data-mobile-onboarding-step={step}
      data-mobile-onboarding-visible-step={displayedStep}
      data-gateway-flow-screen
      data-vite-offline-allow-descendants="true"
      data-vite-offline-allow-submit={isPreAuth ? "true" : undefined}
      data-tap-vibration="firm"
      data-flow-button-sound="auth"
      className="mx-auto flex h-[min(76vh,44rem)] min-h-0 w-full max-w-sm flex-col overflow-visible supports-[height:100dvh]:h-[min(76dvh,44rem)]"
      style={reserveMascotHeader
        ? {
          height: "min(62dvh, calc(100dvh - 15rem - env(safe-area-inset-top) - env(safe-area-inset-bottom)))",
        }
        : undefined}
    >
      <input type="hidden" name="preferredUiLocale" value={preferredUiLocale} />
      <input type="hidden" name="preferredLanguageCode" value={preferredLanguageCode} />
      {!isLoginLanguageRefresh ? (
        <>
          <input type="hidden" name="preferredTier" value="all" />
          <input type="hidden" name="profilePictureIndex" value={profilePictureIndex} />
          <input type="hidden" name="skipRedirect" value="on" />
        </>
      ) : null}
      <MobileAuthBackButton onClick={goBack} />

      <GatewayFlowTransition
        className="flex min-h-0 flex-1 flex-col"
        direction={stepTransitionDirection}
        transitionKey={step}
        onCommit={() => setDisplayedStep(step)}
        onPhaseChange={() => undefined}
      >
        <>
          <div data-gateway-flow-item data-gateway-flow-order="0" className="relative shrink-0 pb-5 pt-1 text-center">
            <h2 className="font-display text-3xl font-semibold leading-tight text-foreground">{heading}</h2>
          </div>

          {isLanguageStep ? (
            <div data-gateway-flow-item data-gateway-flow-order="1" className="relative z-0 min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-1">
              <div className="grid grid-cols-2 gap-x-2 gap-y-5 pb-3">
                {orderedLanguages.map((language) => {
                  const selected = step === "native"
                    ? preferredUiLocale === language.code
                    : preferredLanguageCode === language.code;

                  return (
                    <button
                      key={language.code}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        if (step === "native") {
                          selectNativeLanguage(language.code);
                        } else {
                          selectLearningLanguage(language.code);
                        }
                      }}
                      className={cn(
                        "flex min-h-28 flex-col items-center justify-center gap-2 rounded-lg px-2 text-center transition-transform duration-200 active:scale-95",
                        selected ? "scale-[1.03]" : "text-foreground-secondary hover:text-foreground",
                      )}
                    >
                      <span
                        data-onboarding-language-flag={language.code}
                        data-selected={selected ? "true" : "false"}
                        className="inline-flex transition-all duration-300"
                      >
                        <LanguageFlagWithBrandOutline
                          code={language.code}
                          selected={selected}
                          className="size-20"
                          imageClassName="scale-100"
                          outlineInset="-inset-1.5"
                          outlineTone="white"
                        />
                      </span>
                      <span className={cn(
                        "text-sm font-semibold leading-tight",
                        selected
                          ? "text-base font-bold text-white"
                          : "text-white",
                      )}>
                        {getLanguageDisplayName(language.code, locale)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div data-gateway-flow-item data-gateway-flow-order="1" className="relative z-0 min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-1">
              <ProfilePictureOptionGrid
                selectedIndex={profilePictureIndex}
                onSelect={setProfilePictureIndex}
                appearance="onboarding"
                className="pb-3"
              />
            </div>
          )}
        </>
      </GatewayFlowTransition>

      <div
        data-gateway-flow-action
        data-gateway-flow-item
        data-gateway-flow-order="2"
        className="relative z-10 shrink-0 pt-5"
      >
        <FormMessage state={state} />
        {!shouldSubmit ? (
          <div className={cn("mobile-primary-action-depth mx-auto w-[92%] rounded-2xl", actionDepthClass)}>
            <button
              type="button"
              disabled={isStepTransitioning}
              onClick={advanceLanguageStep}
              className={cn(
                actionButtonShapeClass,
                actionButtonClass,
              )}
            >
              {t("auth.onboarding.selectLanguage")}
            </button>
          </div>
        ) : (
          <div className={cn("mobile-primary-action-depth mx-auto w-[92%] rounded-2xl", actionDepthClass)}>
            <SubmitButton
              data-onboarding-picture-submit={displayedStep === "picture" ? "true" : undefined}
              data-login-language-submit={isLoginLanguageRefresh ? "true" : undefined}
              aria-busy={isLoginLanguageSubmitPending}
              pendingOverride={isLoginLanguageRefresh ? isLoginLanguageSubmitPending : undefined}
              disabled={isStepTransitioning}
              onClick={isLoginLanguageRefresh
                ? () => {
                  if (formRef.current) {
                    startLoginLanguageRefresh(formRef.current);
                  }
              }
                : undefined}
              className={cn(
                actionButtonShapeClass,
                actionButtonClass,
              )}
              pendingLabel={t("auth.onboarding.pending")}
            >
              {t("auth.onboarding.continue")}
            </SubmitButton>
          </div>
        )}
      </div>
    </form>
  );
}
