"use client";

import Image from "next/image";
import { LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  getWebpFrameSequenceFrameCount,
  getWebpFrameSequenceFrameSource,
  preloadWebpFrameSequence,
  WebpFrameSequencePlayer,
  type WebpFrameSequencePlayerHandle,
} from "@/components/webp-frame-sequence-player";
import { usePathname } from "next/navigation";
import { useLocale, useT } from "@/i18n/locale-provider";
import type { TranslationKey, TranslationValues } from "@/i18n/dictionaries";
import { isTutorialVisibleState, useTutorialStore } from "@/features/tutorial/tutorial-store";
import { TUTORIAL_CHOICES } from "@/features/tutorial/tutorial-choice-options";
import {
  dispatchTutorialCardLayerClosed,
  dispatchTutorialCardLayerOpened,
  dispatchTutorialCardLayerPromptChanged,
  dispatchTutorialCardLayerRequested,
  type TutorialCardLayer,
} from "@/features/tutorial/tutorial-card-session";
import { getTargetForStep, getTutorialStep, type TutorialTarget } from "@/features/tutorial/tutorial-targets";
import { cn } from "@/lib/utils";
import { canUseSuperWater, formatSuperWaterText, formatSuperWaterUppercaseText } from "@/lib/super-water";
import { playFlowButtonSound, resetFlowButtonSoundSequence } from "@/lib/flow-button-sound";
import {
  getTutorialSpeechKeyForTranslationKey,
  playTutorialSpeech,
  preloadTutorialSpeech,
  stopTutorialSpeech,
  type TutorialSpeechKey,
} from "@/features/tutorial/tutorial-speech";
import { vibrate } from "@/lib/vibration";
import { trackAnalyticsEvent } from "@/lib/analytics-events";
import { sendTwaAnalyticsEvent, trackTwaQualityActivation } from "@/lib/twa-analytics";

const MOBILE_BREAKPOINT = 1023;
const SPOTLIGHT_PADDING = 18;
const VIEWPORT_GAP = 16;
const CALLOUT_WIDTH = 300;
const MESSAGE_HEIGHT = 96;
const TUTORIAL_ARROW_TIP_OFFSET = 22;
const TUTORIAL_ARROW_IMAGE_WIDTH = 112;
const TUTORIAL_ARROW_SCALE = 0.8;
const TUTORIAL_ARROW_SOURCE_WIDTH = 433;
const TUTORIAL_ARROW_SOURCE_HEIGHT = 305;
const TUTORIAL_START_DELAY_MS = 700;
const WELCOME_ANIMATION_DURATION_MS = 2155;
const WELCOME_STARTUP_TIMEOUT_MS = 2500;
const WELCOME_FRAMES_PREPARATION_TIMEOUT_MS = 6000;
const WELCOME_AUDIO_ASSET_VERSION = "20261024-45fps-1";
const SCREEN_TRANSITION_MS = 1000;
const SCREEN_SCROLL_DELAY_MS = 400;
const ORIGIN_SCREEN_ENTER_MS = 650;
const ORIGIN_SCREEN_CLOSE_TOTAL_MS = 860;
const CHOICE_SCREEN_EXIT_FALLBACK_MS = 1_500;
const LAYER_MESSAGE_VISIBLE_MS = 1500;
const LAYER_OPEN_RECOVERY_TIMEOUT_MS = 4000;
const TUTORIAL_MESSAGE_SURFACE_CLASS =
  "border-0 shadow-none outline-none ring-0";

interface SpotlightPosition {
  target: TutorialTarget;
  shape: "rectangle" | "circle";
  left: number;
  top: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  radius: number;
  calloutTop: number;
  arrowDirection: -1 | 1;
  arrowOffsetX: number;
  arrowEndY: number;
}

type TutorialPhase = "visible" | "transition" | "layer-wait" | "layer-message" | "layer";

export function LandingTutorial() {
  const pathname = usePathname();
  const { locale } = useLocale();
  const t = useT();
  const useSuperWater = canUseSuperWater(locale);
  const active = useTutorialStore((state) => state.active);
  const completed = useTutorialStore((state) => state.completed);
  const introSeen = useTutorialStore((state) => state.introSeen);
  const step = useTutorialStore((state) => state.step);
  const testMode = useTutorialStore((state) => state.testMode);
  const begin = useTutorialStore((state) => state.begin);
  const advance = useTutorialStore((state) => state.advance);
  const complete = useTutorialStore((state) => state.complete);
  const reset = useTutorialStore((state) => state.reset);
  const enableTestMode = useTutorialStore((state) => state.enableTestMode);
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.innerWidth <= MOBILE_BREAKPOINT);
  const [position, setPosition] = useState<SpotlightPosition | null>(null);
  const [phase, setPhase] = useState<TutorialPhase>("visible");
  const [welcomeStage, setWelcomeStage] = useState<"welcome" | "add-cards">("welcome");
  const [showWelcomeBehindChoices, setShowWelcomeBehindChoices] = useState(false);
  const [activeLayer, setActiveLayer] = useState<string | null>(null);
  const [isWelcomeExiting, setIsWelcomeExiting] = useState(false);
  const [isChoiceExiting, setIsChoiceExiting] = useState(false);
  const [isMessageExiting, setIsMessageExiting] = useState(false);
  const [isLayerMessageExiting, setIsLayerMessageExiting] = useState(false);
  const [tutorialStartReady, setTutorialStartReady] = useState(false);
  const [isLandingReady, setIsLandingReady] = useState(false);
  const welcomeUnderlayTimerRef = useRef<number | null>(null);
  const transitionTimerRef = useRef<number | null>(null);
  const choiceExitActionRef = useRef<(() => void) | null>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const phaseRef = useRef<TutorialPhase>("visible");
  const layerRef = useRef<string | null>(null);
  const layerMessageTimerRef = useRef<number | null>(null);
  const layerMessageCloseTimerRef = useRef<number | null>(null);
  const layerOpenRecoveryTimerRef = useRef<number | null>(null);
  const allowProgrammaticTargetClickRef = useRef(false);
  const completionStartedRef = useRef(false);
  const testModeUrlHandledRef = useRef(false);
  const tutorialButtonSoundFlowActiveRef = useRef(false);
  const lastSpokenBubbleRef = useRef<string | null>(null);
  const isVisible = isTutorialVisibleState({ active, completed, testMode });
  const isTutorialStarting = isVisible && !tutorialStartReady;
  const currentStep = getTutorialStep(step);
  const shouldHoldChoiceExit = isChoiceExiting
    && isVisible
    && isMobile
    && pathname === "/";
  const shouldShowWelcome = isVisible && tutorialStartReady && !introSeen && phase === "visible";
  const isTutorialButtonSoundFlowActive = isVisible && isMobile && isLandingReady && pathname === "/";
  const tutorialBubbleSpeechText = !isTutorialButtonSoundFlowActive || shouldShowWelcome
    ? null
    : phase === "layer-message"
      ? t("tutorial.cardCollectionPrompt")
      : phase === "visible" && currentStep?.messageKey && (
        currentStep.mode === "message" || (currentStep.mode === "target" && position)
      )
        ? t(currentStep.messageKey as TranslationKey)
        : null;
  const tutorialBubbleSpeechKey = tutorialBubbleSpeechText === null
    ? null
    : phase === "layer-message"
      ? `layer-message:${activeLayer ?? "unknown"}:${step}`
      : `step-message:${currentStep?.key ?? "unknown"}:${step}`;
  const tutorialBubbleSpeechAssetKey: TutorialSpeechKey | null = tutorialBubbleSpeechText === null
    ? null
    : phase === "layer-message"
      ? "card-collection-prompt"
      : getTutorialSpeechKeyForTranslationKey(currentStep?.messageKey ?? "");

  useEffect(() => {
    if (!isVisible || !isMobile || pathname !== "/") return;
    preloadTutorialSpeech(locale);
  }, [isMobile, isVisible, locale, pathname]);

  useEffect(() => {
    // Keep speech alive across tutorial screens. Only cancel it when the
    // tutorial leaves its mobile landing scope entirely.
    if (isVisible && isMobile && pathname === "/") return;
    stopTutorialSpeech();
  }, [isMobile, isVisible, pathname]);

  useEffect(() => {
    if (!isTutorialButtonSoundFlowActive) {
      tutorialButtonSoundFlowActiveRef.current = false;
      return;
    }

    if (!tutorialButtonSoundFlowActiveRef.current) {
      resetFlowButtonSoundSequence("tutorial");
      tutorialButtonSoundFlowActiveRef.current = true;
    }
  }, [isTutorialButtonSoundFlowActive]);

  useEffect(() => {
    if (!tutorialBubbleSpeechText || !tutorialBubbleSpeechKey || !tutorialBubbleSpeechAssetKey) {
      lastSpokenBubbleRef.current = null;
      return;
    }

    const speechKey = `${tutorialBubbleSpeechKey}:${locale}:${tutorialBubbleSpeechText}`;
    if (lastSpokenBubbleRef.current === speechKey) return;

    lastSpokenBubbleRef.current = speechKey;
    playTutorialSpeech(tutorialBubbleSpeechAssetKey, locale);
  }, [locale, tutorialBubbleSpeechAssetKey, tutorialBubbleSpeechKey, tutorialBubbleSpeechText]);

  function updatePhase(nextPhase: TutorialPhase) {
    const previousPhase = phaseRef.current;
    const activeLayer = layerRef.current;
    phaseRef.current = nextPhase;
    setPhase(nextPhase);

    if (activeLayer && previousPhase === "layer-message" && nextPhase !== "layer-message") {
      dispatchTutorialCardLayerPromptChanged({ layer: activeLayer as TutorialCardLayer, active: false });
    } else if (activeLayer && previousPhase !== "layer-message" && nextPhase === "layer-message") {
      dispatchTutorialCardLayerPromptChanged({ layer: activeLayer as TutorialCardLayer, active: true });
    }
  }

  function updateActiveLayer(nextLayer: string | null) {
    layerRef.current = nextLayer;
    setActiveLayer(nextLayer);
  }

  const clearTutorialTimers = useCallback(() => {
    if (welcomeUnderlayTimerRef.current !== null) window.clearTimeout(welcomeUnderlayTimerRef.current);
    if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    if (layerMessageTimerRef.current !== null) window.clearTimeout(layerMessageTimerRef.current);
    if (layerMessageCloseTimerRef.current !== null) window.clearTimeout(layerMessageCloseTimerRef.current);
    if (layerOpenRecoveryTimerRef.current !== null) window.clearTimeout(layerOpenRecoveryTimerRef.current);
    welcomeUnderlayTimerRef.current = null;
    transitionTimerRef.current = null;
    choiceExitActionRef.current = null;
    scrollTimerRef.current = null;
    layerMessageTimerRef.current = null;
    layerMessageCloseTimerRef.current = null;
    layerOpenRecoveryTimerRef.current = null;
  }, []);

  const finishWelcomeUnderlayTransition = useCallback(() => {
    if (welcomeUnderlayTimerRef.current !== null) window.clearTimeout(welcomeUnderlayTimerRef.current);
    welcomeUnderlayTimerRef.current = null;
    setShowWelcomeBehindChoices(false);
  }, []);

  const startInvisibleTransition = useCallback((options?: { scrollToTopAfterMs?: number; onComplete?: () => void }) => {
    updatePhase("transition");
    setPosition(null);
    if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);

    if (options?.scrollToTopAfterMs !== undefined) {
      scrollTimerRef.current = window.setTimeout(() => {
        document.querySelector<HTMLElement>("[data-mobile-landing-dashboard]")?.scrollTo({ top: 0, behavior: "smooth" });
      }, options.scrollToTopAfterMs);
    }

    transitionTimerRef.current = window.setTimeout(() => {
      if (!options?.onComplete) {
        advance();
      }
      updateActiveLayer(null);
      if (options?.onComplete) {
        options.onComplete();
      } else {
        updatePhase("visible");
      }
      transitionTimerRef.current = null;
    }, SCREEN_TRANSITION_MS);
  }, [advance]);

  const finishChoiceScreenExit = useCallback(() => {
    const action = choiceExitActionRef.current;
    if (!action) return;

    choiceExitActionRef.current = null;
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    action();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const isTestUrl = params.get("tutorial-test") === "1" || params.get("tutorial-debug") === "1";
    if (isTestUrl && !testModeUrlHandledRef.current) {
      testModeUrlHandledRef.current = true;
      reset();
      enableTestMode();
    }
  }, [enableTestMode, pathname, reset]);

  useEffect(() => {
    let readyFrame: number | null = null;

    const updateLandingReadiness = () => {
      const ready = isLandingPageReady();
      if (!ready) {
        if (readyFrame !== null) window.cancelAnimationFrame(readyFrame);
        readyFrame = null;
        setIsLandingReady(false);
        return;
      }

      if (readyFrame !== null) return;
      readyFrame = window.requestAnimationFrame(() => {
        readyFrame = null;
        setIsLandingReady(isLandingPageReady());
      });
    };

    const observer = new MutationObserver(updateLandingReadiness);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["aria-hidden", "class", "style"],
      childList: true,
      subtree: true,
    });
    window.addEventListener("resize", updateLandingReadiness);
    updateLandingReadiness();

    return () => {
      if (readyFrame !== null) window.cancelAnimationFrame(readyFrame);
      observer.disconnect();
      window.removeEventListener("resize", updateLandingReadiness);
    };
  }, []);

  useEffect(() => {
    // A landing readiness change must not unmount a choice screen mid-exit.
    if (shouldHoldChoiceExit) return;

    if (!isVisible || !isMobile || !isLandingReady || pathname !== "/") {
      // This effect also resets the tutorial's transient UI when the route/auth layer changes.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTutorialStartReady(false);
      updatePhase("visible");
      updateActiveLayer(null);
      completionStartedRef.current = false;
      setIsWelcomeExiting(false);
      setWelcomeStage("welcome");
      setShowWelcomeBehindChoices(false);
      setIsChoiceExiting(false);
      setIsMessageExiting(false);
      setIsLayerMessageExiting(false);
      clearTutorialTimers();
      return;
    }

    // Keep the one-time landing readiness gate open across internal tutorial
    // state changes (for example, when a card-add layer finishes opening).
    // Re-arming it here briefly puts a transparent "Starting tutorial" layer
    // over the active sheet and blocks the user's first interaction.
    if (tutorialStartReady) return;

    const startTimer = window.setTimeout(() => setTutorialStartReady(true), TUTORIAL_START_DELAY_MS);
    return () => window.clearTimeout(startTimer);
  }, [clearTutorialTimers, isLandingReady, isMobile, isVisible, pathname, shouldHoldChoiceExit, tutorialStartReady]);

  const updatePosition = useCallback(() => {
    const mobile = window.innerWidth <= MOBILE_BREAKPOINT;
    setIsMobile(mobile);
    const state = useTutorialStore.getState();
    const shouldRender = isTutorialVisibleState(state);
    const target = getTargetForStep(state.step, window.location.pathname);
    if (!mobile || !shouldRender || !isLandingReady || phaseRef.current !== "visible" || !target) {
      setPosition(null);
      return;
    }

    const element = findVisibleElement(target.selector);
    if (!element) {
      setPosition(null);
      return;
    }

    const rect = element.getBoundingClientRect();
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const radius = Math.hypot(rect.width, rect.height) / 2 + SPOTLIGHT_PADDING;
    const shape = target.key === "landing-card-center" || target.key === "start-learning" ? "rectangle" : "circle";
    const left = shape === "rectangle" ? rect.left - SPOTLIGHT_PADDING : centerX - radius;
    const top = shape === "rectangle" ? rect.top - SPOTLIGHT_PADDING : centerY - radius;
    const width = shape === "rectangle" ? rect.width + SPOTLIGHT_PADDING * 2 : radius * 2;
    const height = shape === "rectangle" ? rect.height + SPOTLIGHT_PADDING * 2 : radius * 2;
    const isCalloutBelowTarget = centerY <= viewportHeight / 2;
    const preferredCalloutTop = isCalloutBelowTarget
      ? clamp(top + height + 42, VIEWPORT_GAP, viewportHeight - MESSAGE_HEIGHT - VIEWPORT_GAP)
      : clamp(top - MESSAGE_HEIGHT - 42, VIEWPORT_GAP, viewportHeight - MESSAGE_HEIGHT - VIEWPORT_GAP);
    const isActionTarget = target.key === "landing-card-center" || target.key === "start-learning";
    const calloutOffsetY = target.key === "landing-card-center" ? -80 : target.key === "start-learning" ? -50 : 0;
    const calloutTop = clamp(
      preferredCalloutTop - (isActionTarget ? 40 : 8) + calloutOffsetY,
      VIEWPORT_GAP,
      viewportHeight - MESSAGE_HEIGHT - VIEWPORT_GAP,
    );
    setPosition({
      target,
      shape,
      left,
      top,
      width,
      height,
      centerX,
      centerY,
      radius,
      calloutTop,
      arrowDirection: isCalloutBelowTarget ? -1 : 1,
      arrowOffsetX: target.key === "landing-card-center" ? -75 : 0,
      arrowEndY: isCalloutBelowTarget ? top + height + 5 : top - 5,
    });
  }, [isLandingReady]);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(updatePosition);
    const timerIds = [100, 250, 600].map((delay) => window.setTimeout(updatePosition, delay));
    const observer = new MutationObserver(updatePosition);
    observer.observe(document.body, { attributes: true, attributeFilter: ["class", "style", "aria-hidden"], childList: true, subtree: true });
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.visualViewport?.addEventListener("resize", updatePosition);
    window.visualViewport?.addEventListener("scroll", updatePosition);
    return () => {
      window.cancelAnimationFrame(frameId);
      timerIds.forEach((timerId) => window.clearTimeout(timerId));
      observer.disconnect();
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      window.visualViewport?.removeEventListener("resize", updatePosition);
      window.visualViewport?.removeEventListener("scroll", updatePosition);
    };
  }, [active, completed, pathname, step, testMode, updatePosition]);

  useEffect(() => {
    if (phase !== "layer-wait" || !activeLayer) return;
    const getOpenLayer = () => Array.from(document.querySelectorAll<HTMLElement>(`[data-tutorial-layer="${activeLayer}"]`)).find((element) => {
      if (element.getAttribute("aria-hidden") === "true") return false;
      const style = window.getComputedStyle(element);
      return style.display !== "none" && style.visibility !== "hidden";
    }) ?? null;
    const checkLayer = () => {
      const openLayer = getOpenLayer();
      if (!openLayer) return;

      const cardSwipeIsEntering = activeLayer === "draw-cards"
        && openLayer.matches(".card-swipe-overlay")
        && openLayer.getAttribute("data-card-swipe-entry-complete") !== "true";
      if (cardSwipeIsEntering) return;

      updatePhase("layer-message");
    };
    const observer = new MutationObserver(checkLayer);
    observer.observe(document.body, { attributes: true, childList: true, subtree: true });
    checkLayer();
    return () => observer.disconnect();
  }, [activeLayer, phase]);

  useEffect(() => {
    if (phase !== "layer-wait" || !activeLayer) return;

    layerOpenRecoveryTimerRef.current = window.setTimeout(() => {
      if (phaseRef.current !== "layer-wait" || layerRef.current !== activeLayer) return;

      // A guarded action can fail without changing the landing page state. Do
      // not leave the tutorial's event blocker active forever in that case.
      updateActiveLayer(null);
      setIsChoiceExiting(false);
      updatePhase("visible");
      layerOpenRecoveryTimerRef.current = null;
    }, LAYER_OPEN_RECOVERY_TIMEOUT_MS);

    return () => {
      if (layerOpenRecoveryTimerRef.current !== null) {
        window.clearTimeout(layerOpenRecoveryTimerRef.current);
        layerOpenRecoveryTimerRef.current = null;
      }
    };
  }, [activeLayer, phase]);

  useEffect(() => {
    if (phase !== "layer-message" || !activeLayer) return;

    layerMessageTimerRef.current = window.setTimeout(() => {
      setIsLayerMessageExiting(true);
      layerMessageCloseTimerRef.current = window.setTimeout(() => {
        setIsLayerMessageExiting(false);
        updatePhase("layer");
        layerMessageCloseTimerRef.current = null;
      }, ORIGIN_SCREEN_CLOSE_TOTAL_MS);
      layerMessageTimerRef.current = null;
    }, ORIGIN_SCREEN_ENTER_MS + LAYER_MESSAGE_VISIBLE_MS);

    return () => {
      if (layerMessageTimerRef.current !== null) window.clearTimeout(layerMessageTimerRef.current);
      if (layerMessageCloseTimerRef.current !== null) window.clearTimeout(layerMessageCloseTimerRef.current);
      layerMessageTimerRef.current = null;
      layerMessageCloseTimerRef.current = null;
    };
  }, [activeLayer, phase]);

  useEffect(() => {
    if (phase !== "layer" || !activeLayer) return;
    let hasBeenOpen = false;
    let closeScheduled = false;
    const getOpenLayer = () => Array.from(document.querySelectorAll<HTMLElement>(`[data-tutorial-layer="${activeLayer}"]`)).find((element) => {
      if (element.getAttribute("aria-hidden") === "true") return false;
      const style = window.getComputedStyle(element);
      return style.display !== "none" && style.visibility !== "hidden";
    }) ?? null;
    const checkLayer = () => {
      if (getOpenLayer()) {
        hasBeenOpen = true;
        return;
      }
      if (hasBeenOpen && !closeScheduled) {
        closeScheduled = true;
        dispatchTutorialCardLayerClosed({ layer: activeLayer as "draw-cards" | "custom-card" | "card-groups" });
        updateActiveLayer(null);
        startInvisibleTransition();
      }
    };
    const observer = new MutationObserver(checkLayer);
    observer.observe(document.body, { attributes: true, childList: true, subtree: true });
    checkLayer();
    return () => observer.disconnect();
  }, [activeLayer, phase, startInvisibleTransition]);

  useEffect(() => {
    if (!isVisible || !isMobile || !isLandingReady || pathname !== "/") return;

    const allowTarget = (element: Element | null) => {
      if (!element) return false;
      if (element.closest("[data-tutorial-pricing-link]")) return true;
      if (element.closest("[data-tutorial-restriction-later]")) return true;
      if (element.closest("[data-tutorial-subscription-overlay]")) return true;
      if (phaseRef.current === "transition") return false;
      if (phaseRef.current === "layer") {
        const layer = layerRef.current;
        return Boolean(layer && (element.closest(`[data-tutorial-layer="${layer}"]`) || element.closest(`[data-tutorial-layer-portal="${layer}"]`)));
      }
      if (phaseRef.current === "layer-wait" || phaseRef.current === "layer-message") return false;
      if (shouldShowWelcome) return Boolean(element.closest("[data-landing-tutorial-welcome-next], [data-landing-tutorial-skip]"));
      if (phaseRef.current === "visible" && currentStep?.mode === "choice") return Boolean(element.closest("[data-landing-tutorial-choice]"));
      if (phaseRef.current === "visible" && currentStep?.mode === "message") return Boolean(element.closest("[data-landing-tutorial-next]"));
      if (phaseRef.current === "visible" && currentStep?.mode === "target" && currentStep.selector) return Boolean(element.closest(currentStep.selector));
      return false;
    };
    const getElement = (event: Event) => event.target instanceof Element ? event.target : document.activeElement;
    const blockEvent = (event: Event) => {
      if (event.type === "keydown" && (event as KeyboardEvent).key === "Escape" && phaseRef.current === "layer") return;
      if (event.type === "click" && allowProgrammaticTargetClickRef.current) return;
      if (allowTarget(getElement(event))) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const eventNames = ["pointerdown", "pointerup", "pointermove", "touchstart", "touchmove", "wheel", "click", "contextmenu", "keydown"];
    eventNames.forEach((name) => document.addEventListener(name, blockEvent, true));
    return () => eventNames.forEach((name) => document.removeEventListener(name, blockEvent, true));
  }, [currentStep, isLandingReady, isMobile, isVisible, pathname, shouldShowWelcome]);

  useEffect(() => {
    if (!isVisible || !isMobile || !isLandingReady || pathname !== "/") return;
    const handleTargetClick = (event: MouseEvent) => {
      if (allowProgrammaticTargetClickRef.current) {
        allowProgrammaticTargetClickRef.current = false;
        return;
      }
      if (phaseRef.current !== "visible") return;
      const element = event.target instanceof Element ? event.target : null;
      const current = getTutorialStep(useTutorialStore.getState().step);
      if (!element || current?.mode !== "target" || !current.selector || !element.closest(current.selector)) return;

      const clickable = element.closest<HTMLElement>("button, a, [role='button'], [data-clickable]");
      if (!clickable) return;

      playFlowButtonSound("tutorial");
      vibrate("firm-tap");
      const previousNoTapVibrate = clickable.getAttribute("data-no-tap-vibrate");
      const previousNoFlowButtonSound = clickable.getAttribute("data-no-flow-button-sound");
      clickable.setAttribute("data-no-tap-vibrate", "");
      clickable.setAttribute("data-no-flow-button-sound", "");
      window.setTimeout(() => {
        if (previousNoTapVibrate === null) {
          clickable.removeAttribute("data-no-tap-vibrate");
        } else {
          clickable.setAttribute("data-no-tap-vibrate", previousNoTapVibrate);
        }
        if (previousNoFlowButtonSound === null) {
          clickable.removeAttribute("data-no-flow-button-sound");
        } else {
          clickable.setAttribute("data-no-flow-button-sound", previousNoFlowButtonSound);
        }
      }, 0);

      if (current.key === "landing-card-center") {
        const target = element.closest(current.selector);
        if (!(target instanceof HTMLButtonElement)) return;

        // The tutorial's document-level capture listener can race the landing
        // dashboard's delegated React click handler. Replay the actual Cards
        // button click explicitly, then remove the tutorial overlay in the same
        // turn so the card list opens without a visible intermediate frame.
        event.preventDefault();
        event.stopPropagation();
        allowProgrammaticTargetClickRef.current = true;
        try {
          target.click();
        } finally {
          window.setTimeout(() => { allowProgrammaticTargetClickRef.current = false; }, 0);
        }
        if (phaseRef.current === "visible") startInvisibleTransition();
      } else if (current.key === "start-learning") {
        if (completionStartedRef.current) return;
        completionStartedRef.current = true;
        const target = element.closest(current.selector);
        if (!(target instanceof HTMLElement)) {
          completionStartedRef.current = false;
          return;
        }

        // Persist completion and replay the original action in the same click
        // turn so the tutorial target disappears immediately when pressed.
        event.preventDefault();
        event.stopPropagation();
        complete();
        if (!testMode) {
          trackAnalyticsEvent("tutorial_completed");
          sendTwaAnalyticsEvent("fd_tutorial_complete", { once: true });
          trackTwaQualityActivation("tutorial_completed");
        }
        allowProgrammaticTargetClickRef.current = true;
        try {
          target.click();
        } finally {
          window.setTimeout(() => { allowProgrammaticTargetClickRef.current = false; }, 0);
        }
      }
    };
    // Capture the click before the real action's React handler can start a
    // route transition and unmount this tutorial. The completion state must
    // be persisted in the same click turn or the tutorial can reappear when
    // the user returns from /learn.
    document.addEventListener("click", handleTargetClick, true);
    return () => document.removeEventListener("click", handleTargetClick, true);
  }, [complete, isLandingReady, isMobile, isVisible, pathname, startInvisibleTransition, testMode]);

  if (!isVisible || !isMobile || (!isLandingReady && !shouldHoldChoiceExit) || pathname !== "/") return null;
  if (isTutorialStarting) return <TutorialStartScreen />;

  function handleBeginTutorial() {
    if (isWelcomeExiting || showWelcomeBehindChoices || welcomeUnderlayTimerRef.current !== null) return;
    begin();
    setShowWelcomeBehindChoices(true);
    welcomeUnderlayTimerRef.current = window.setTimeout(
      finishWelcomeUnderlayTransition,
      ORIGIN_SCREEN_ENTER_MS + 100,
    );
  }

  function handleWelcomeNext() {
    if (isWelcomeExiting) return;
    if (welcomeStage === "add-cards") {
      handleBeginTutorial();
      return;
    }
    setWelcomeStage("add-cards");
  }

  function handleSkipTutorial() {
    if (completionStartedRef.current) return;
    completionStartedRef.current = true;
    complete();
    if (!testMode) trackAnalyticsEvent("tutorial_skipped");
  }

  function handleChoice(choice: (typeof TUTORIAL_CHOICES)[number], sourceButton: HTMLButtonElement) {
    if (phaseRef.current !== "visible" || isChoiceExiting || choiceExitActionRef.current) return;
    if (!testMode) {
      trackAnalyticsEvent("tutorial_card_add_method_selected", {
        method: choice.key === "groups" ? "group" : choice.key,
      });
    }
    finishWelcomeUnderlayTransition();
    const target = findVisibleElement(choice.selector);
    const rect = (target ?? sourceButton).getBoundingClientRect();
    const origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    setIsChoiceExiting(true);
    setPosition(null);
    choiceExitActionRef.current = () => {
      startInvisibleTransition({
        onComplete: () => {
          const targetElement = findVisibleElement(choice.selector) as HTMLElement | null;
          if (targetElement) {
            allowProgrammaticTargetClickRef.current = true;
            try {
              targetElement.click();
            } finally {
              window.setTimeout(() => { allowProgrammaticTargetClickRef.current = false; }, 0);
            }
          }
          // Keep the native click path for normal React handling, but also
          // provide a direct state-opening path for guarded mobile actions.
          dispatchTutorialCardLayerRequested({ layer: choice.layer });
          updateActiveLayer(choice.layer);
          dispatchTutorialCardLayerOpened({ layer: choice.layer, origin });
          setIsChoiceExiting(false);
          updatePhase("layer-wait");
        },
      });
    };
    // Advance only after the exit animation finishes; the timer covers browsers
    // that suppress animationend (for example, reduced-motion configurations).
    transitionTimerRef.current = window.setTimeout(finishChoiceScreenExit, CHOICE_SCREEN_EXIT_FALLBACK_MS);
  }

  function handleMessageContinue() {
    if (phaseRef.current !== "visible" || isMessageExiting) return;
    setIsMessageExiting(true);
    transitionTimerRef.current = window.setTimeout(() => {
      setIsMessageExiting(false);
      startInvisibleTransition({ scrollToTopAfterMs: SCREEN_SCROLL_DELAY_MS });
    }, ORIGIN_SCREEN_CLOSE_TOTAL_MS);
  }

  if (shouldShowWelcome || showWelcomeBehindChoices) {
    const isAddCardsStage = welcomeStage === "add-cards";
    return <>
      <WelcomeTutorialScreen
        key="tutorial-welcome"
        exiting={isWelcomeExiting}
        underlay={showWelcomeBehindChoices}
        stage={welcomeStage}
        label={t(isAddCardsStage ? "tutorial.welcomeAddCards" : "tutorial.welcome")}
        nextLabel={t(isAddCardsStage ? "tutorial.addCards" : "tutorial.next")}
        onNext={handleWelcomeNext}
        skipLabel={t("tutorial.skip")}
        onSkip={handleSkipTutorial}
      />
      {showWelcomeBehindChoices ? <TutorialChoiceScreen
        key="tutorial-card-choices"
        exiting={false}
        entering
        onEnterComplete={finishWelcomeUnderlayTransition}
        title={t("tutorial.cardModes.title")}
        choices={TUTORIAL_CHOICES}
        t={t}
        onChoice={handleChoice}
      /> : null}
    </>;
  }
  if (phase === "transition") return <TutorialTransitionScreen />;
  if (phase === "layer-wait") return <TutorialTransitionScreen />;
  if (phase === "layer-message") return <TutorialLayerMessageScreen message={t("tutorial.cardCollectionPrompt")} exiting={isLayerMessageExiting} />;
  if (phase === "layer") return null;
  if (currentStep?.mode === "choice") return <>
    <TutorialChoiceScreen key="tutorial-card-choices" exiting={isChoiceExiting} title={t("tutorial.cardModes.title")} choices={TUTORIAL_CHOICES} t={t} onChoice={handleChoice} onExitComplete={finishChoiceScreenExit} />
  </>;
  if (currentStep?.mode === "message") return <TutorialMessageScreen exiting={isMessageExiting} message={t((currentStep.messageKey ?? "tutorial.landingCardsMessage") as TranslationKey)} nextLabel={t(currentStep.key === "card-collection-message" ? "tutorial.collectionMessageButton" : "tutorial.next")} onNext={handleMessageContinue} />;
  if (!position || !currentStep?.messageKey) return null;

  const mask = `radial-gradient(circle ${position.radius}px at ${position.centerX}px ${position.centerY}px, transparent ${Math.max(0, position.radius - 1)}px, #000 ${position.radius}px)`;
  return (
      <div data-landing-tutorial data-landing-tutorial-phase="target" role="dialog" aria-modal="true" aria-label={t(currentStep.messageKey as TranslationKey)} className="tutorial-origin-overlay pointer-events-none fixed inset-0 z-[1000]">
      <div aria-hidden="true" className="tutorial-origin-overlay__circle" />
      <div className="tutorial-origin-overlay__viewport">
      {position.shape === "circle" ? <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-black/80" style={{ maskImage: mask, WebkitMaskImage: mask } as CSSProperties} /> : (
        <>
          <div aria-hidden="true" data-landing-tutorial-rect-mask className="pointer-events-none absolute left-0 right-0 top-0 bg-black/80" style={{ height: position.top }} />
          <div aria-hidden="true" data-landing-tutorial-rect-mask className="pointer-events-none absolute left-0 bg-black/80" style={{ top: position.top, width: position.left, height: position.height }} />
          <div aria-hidden="true" data-landing-tutorial-rect-mask className="pointer-events-none absolute right-0 bg-black/80" style={{ top: position.top, left: position.left + position.width, height: position.height }} />
          <div aria-hidden="true" data-landing-tutorial-rect-mask className="pointer-events-none absolute bottom-0 left-0 right-0 bg-black/80" style={{ top: position.top + position.height }} />
        </>
      )}
      <div aria-hidden="true" data-landing-tutorial-spotlight data-spotlight-shape={position.shape} className={cn("pointer-events-none absolute border-[5px] border-brand shadow-[0_0_0_1px_color-mix(in_srgb,var(--brand)_15%,transparent),0_0_28px_color-mix(in_srgb,var(--brand)_55%,transparent)] transition-[left,top,width,height,border-radius] duration-500 ease-[cubic-bezier(0.85,0,0.15,1)] motion-reduce:transition-none", position.shape === "circle" ? "rounded-full" : "rounded-lg")} style={{ left: position.left, top: position.top, width: position.width, height: position.height }} />
      <TutorialArrow key={step} position={position} />
      <div key={`callout-${step}`} data-tutorial-callout-position className="pointer-events-none absolute z-20" style={{ left: "50%", top: position.calloutTop, width: `min(${CALLOUT_WIDTH}px, calc(100vw - ${VIEWPORT_GAP * 2}px))`, transform: "translateX(-50%)" }}>
        <div data-landing-tutorial-callout className="tutorial-origin-overlay__item" style={{ animationDelay: "520ms" }}>
          <Image aria-hidden="true" alt="" data-tutorial-callout-mascot className="pointer-events-none absolute -left-3 top-8 z-10 h-auto w-24" height={512} priority src="/mascots/mascot5.webp" width={512} />
          <p data-landing-tutorial-message className={cn("relative z-20 ml-20 flex min-h-24 items-center rounded-lg bg-brand px-4 py-3 text-center text-lg font-semibold leading-snug text-white", TUTORIAL_MESSAGE_SURFACE_CLASS, useSuperWater && "font-super-water")} style={{ transform: currentStep.key === "start-learning" ? "translateY(-20px)" : undefined }}><TutorialMessageTail />{formatSuperWaterText(locale, t(currentStep.messageKey as TranslationKey))}</p>
        </div>
      </div>
      </div>
    </div>
  );
}

function WelcomeTutorialScreen({ exiting, underlay, stage, label, nextLabel, skipLabel, onNext, onSkip }: { exiting: boolean; underlay: boolean; stage: "welcome" | "add-cards"; label: string; nextLabel: string; skipLabel: string; onNext: () => void; onSkip: () => void }) {
  const { locale } = useLocale();
  const useSuperWater = canUseSuperWater(locale);
  const isAddCardsStage = stage === "add-cards";
  const [isPlaybackComplete, setIsPlaybackComplete] = useState(false);
  const [hasFrameSequenceError, setHasFrameSequenceError] = useState(false);
  const [allFramesReady, setAllFramesReady] = useState(false);
  const [frameSequenceReady, setFrameSequenceReady] = useState(false);
  const framePlayerRef = useRef<WebpFrameSequencePlayerHandle>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const playbackStartedRef = useRef(false);
  const playbackCompletedRef = useRef(false);
  const playbackStartTimerRef = useRef<number | null>(null);
  const playbackEndTimerRef = useRef<number | null>(null);
  const lastSpokenWelcomeRef = useRef<string | null>(null);
  const isWelcomePreparing = !isAddCardsStage && !hasFrameSequenceError && !(allFramesReady && frameSequenceReady);

  useEffect(() => {
    if (isAddCardsStage) return;

    let cancelled = false;
    const preparationTimeout = window.setTimeout(() => {
      if (!cancelled) setHasFrameSequenceError(true);
    }, WELCOME_FRAMES_PREPARATION_TIMEOUT_MS);

    void preloadWebpFrameSequence(
      "tutorial-welcome",
      getWebpFrameSequenceFrameCount("tutorial-welcome"),
    ).then((ready) => {
      if (cancelled) return;
      window.clearTimeout(preparationTimeout);
      if (ready) setAllFramesReady(true);
      else setHasFrameSequenceError(true);
    }).catch(() => {
      if (cancelled) return;
      window.clearTimeout(preparationTimeout);
      setHasFrameSequenceError(true);
    });

    return () => {
      cancelled = true;
      window.clearTimeout(preparationTimeout);
    };
  }, [isAddCardsStage]);

  useEffect(() => () => {
    framePlayerRef.current?.pause();
    audioRef.current?.pause();
    if (playbackStartTimerRef.current !== null) window.clearTimeout(playbackStartTimerRef.current);
    if (playbackEndTimerRef.current !== null) window.clearTimeout(playbackEndTimerRef.current);
  }, []);

  const finishPlayback = useCallback((showFinalFrameFallback = false) => {
    playbackCompletedRef.current = true;
    if (playbackStartTimerRef.current !== null) {
      window.clearTimeout(playbackStartTimerRef.current);
      playbackStartTimerRef.current = null;
    }
    if (playbackEndTimerRef.current !== null) {
      window.clearTimeout(playbackEndTimerRef.current);
      playbackEndTimerRef.current = null;
    }
    if (showFinalFrameFallback) setHasFrameSequenceError(true);
    framePlayerRef.current?.pause();
    audioRef.current?.pause();
    setIsPlaybackComplete(true);
  }, [setHasFrameSequenceError]);

  const handleFramePlaybackStarted = useCallback(() => {
    if (playbackCompletedRef.current) {
      framePlayerRef.current?.pause();
      return;
    }
    if (playbackStartTimerRef.current !== null) {
      window.clearTimeout(playbackStartTimerRef.current);
      playbackStartTimerRef.current = null;
    }

    try {
      const audioPlayback = audioRef.current?.play();
      void audioPlayback?.catch(() => undefined);
    } catch {
      // Audio is optional; visual playback must continue if the browser rejects it.
    }

    playbackEndTimerRef.current = window.setTimeout(
      () => finishPlayback(true),
      WELCOME_ANIMATION_DURATION_MS + 1200,
    );
  }, [finishPlayback]);

  const handleNext = useCallback(() => {
    if (exiting || isWelcomePreparing) return;
    vibrate("tutorial-next");

    if (!isAddCardsStage) {
      onNext();
      if (playbackStartedRef.current) return;
      playbackStartedRef.current = true;

      if (hasFrameSequenceError) {
        finishPlayback(true);
        return;
      }

      playbackStartTimerRef.current = window.setTimeout(
        () => finishPlayback(true),
        WELCOME_STARTUP_TIMEOUT_MS,
      );
      try {
        framePlayerRef.current?.play();
      } catch {
        finishPlayback(true);
      }
      return;
    }

    onNext();
  }, [exiting, finishPlayback, hasFrameSequenceError, isAddCardsStage, isWelcomePreparing, onNext]);

  useEffect(() => {
    if (underlay || exiting || (isAddCardsStage && !isPlaybackComplete)) {
      if (underlay || exiting) lastSpokenWelcomeRef.current = null;
      return;
    }

    const speechKey = `${stage}:${locale}:${label}`;
    if (lastSpokenWelcomeRef.current === speechKey) return;

    lastSpokenWelcomeRef.current = speechKey;
    playTutorialSpeech(isAddCardsStage ? "welcome-add-cards" : "welcome", locale);
  }, [exiting, isAddCardsStage, isPlaybackComplete, label, locale, stage, underlay]);

  return (
    <div data-landing-tutorial data-landing-tutorial-welcome data-tutorial-welcome-underlay={underlay ? "" : undefined} data-tutorial-welcome-preparing={isWelcomePreparing ? "" : undefined} role="dialog" aria-label={label} aria-modal={underlay ? undefined : "true"} aria-hidden={underlay || undefined} aria-busy={exiting || isWelcomePreparing} className={cn("tutorial-origin-overlay fixed inset-0 z-[1000]", exiting && "tutorial-origin-overlay--closing")}>
      <div aria-hidden="true" className="tutorial-origin-overlay__circle bg-black/80" />
      <div className="tutorial-origin-overlay__viewport flex min-h-[100dvh] touch-none items-center justify-center px-6 text-center">
      <div data-tutorial-welcome-content className="tutorial-origin-overlay__item relative z-10 flex w-full max-w-sm flex-col items-center" style={{ animationDelay: exiting ? "0ms" : "520ms" }}>
        <div aria-hidden="true" data-tutorial-welcome-media-spacer className="aspect-[47/45] w-full max-w-[19rem] shrink-0" />
        {(!isAddCardsStage || isPlaybackComplete) ? <h2 data-tutorial-welcome-step-title className={cn("tutorial-origin-overlay__item mt-4 w-full shrink-0 text-center text-3xl font-bold leading-9 text-white", isAddCardsStage && "tutorial-welcome-ui-scale-in", useSuperWater && "font-super-water")} style={{ animationDelay: exiting ? "70ms" : isAddCardsStage ? "0ms" : "520ms", translate: isAddCardsStage ? "0 35px" : undefined }}>
          {formatSuperWaterText(locale, label)}
        </h2> : null}
        {(!isAddCardsStage || isPlaybackComplete) ? <div data-tutorial-welcome-actions className="relative mt-8 h-14 w-full max-w-64 shrink-0">
          <button type="button" data-landing-tutorial-welcome-next disabled={exiting || isWelcomePreparing} aria-busy={isWelcomePreparing} onClick={handleNext} className={cn("tutorial-origin-overlay__item h-full w-full rounded-lg bg-brand text-xl font-bold text-brand-foreground shadow-sm transition-[background-color,opacity,transform] duration-300 hover:bg-brand-hover active:scale-[0.98] disabled:cursor-wait disabled:opacity-70 focus:outline-none focus-visible:outline-none", useSuperWater && "font-super-water", isAddCardsStage && "tutorial-welcome-ui-scale-in")} style={exiting ? { animationDelay: "140ms", translate: isAddCardsStage ? "0 35px" : undefined } : isAddCardsStage ? { animationDelay: "180ms", translate: "0 35px" } : undefined}><span className="inline-flex items-center justify-center gap-2">{isWelcomePreparing ? <LoaderCircle aria-hidden="true" className="size-5 animate-spin" /> : null}{formatSuperWaterText(locale, nextLabel)}</span></button>
          {!isAddCardsStage ? <button
            type="button"
            data-landing-tutorial-skip
            disabled={exiting}
            onClick={() => {
              vibrate("tutorial-next");
              onSkip();
            }}
            className={cn(
              "tutorial-origin-overlay__item absolute left-0 top-full z-20 mt-8 h-14 w-full rounded-lg bg-[#FAE6CB] text-xl font-bold text-[#0A1E3E] shadow-sm transition-[background-color,opacity,transform] duration-300 hover:bg-[#F7DDBB] active:scale-[0.98] disabled:cursor-wait disabled:opacity-70 focus:outline-none focus-visible:outline-none",
              useSuperWater && "font-super-water",
            )}
          >
            {formatSuperWaterText(locale, skipLabel)}
          </button> : null}
        </div> : null}
      </div>
      <div
        aria-hidden="true"
        data-tutorial-welcome-media
        className="tutorial-origin-overlay__item pointer-events-none absolute left-1/2 top-1/2 z-0 aspect-[47/45] w-[min(19rem,calc(100vw-3rem))] -translate-x-1/2 -translate-y-1/2"
        style={{ top: "calc(50% - 6.25rem)", animationDelay: exiting ? "0ms" : "520ms" }}
      >
        {!isAddCardsStage ? <Image alt="" aria-hidden="true" data-tutorial-welcome-first-frame className="absolute inset-0 z-10 h-full w-full origin-center scale-[1.5] object-contain" height={900} priority src={getWebpFrameSequenceFrameSource("tutorial-welcome", 0)} width={940} /> : null}
        {isAddCardsStage && !isPlaybackComplete && (!frameSequenceReady || hasFrameSequenceError) ? <Image alt="" aria-hidden="true" data-tutorial-welcome-frame-poster className="absolute inset-0 z-10 h-full w-full origin-center scale-[1.5] object-contain" height={900} priority src={getWebpFrameSequenceFrameSource("tutorial-welcome", 0)} width={940} /> : null}
        {isAddCardsStage && isPlaybackComplete && hasFrameSequenceError ? <Image alt="" aria-hidden="true" data-tutorial-welcome-last-frame className="absolute inset-0 z-10 h-full w-full origin-center scale-[1.5] object-contain" height={900} priority src={getWebpFrameSequenceFrameSource("tutorial-welcome", 96)} width={940} /> : null}
        <WebpFrameSequencePlayer
          ref={framePlayerRef}
          assetId="tutorial-welcome"
          className={cn("pointer-events-none absolute inset-0 h-full w-full origin-center scale-[1.5] object-contain", isAddCardsStage && frameSequenceReady && !hasFrameSequenceError ? "z-0 opacity-100" : "z-0 opacity-0")}
          autoPlay={false}
          onReady={() => setFrameSequenceReady(true)}
          onPlay={handleFramePlaybackStarted}
          onEnded={finishPlayback}
          onError={() => {
            setHasFrameSequenceError(true);
            if (playbackStartedRef.current) finishPlayback(true);
          }}
          data-player-id="tutorial-welcome"
        />
        <audio className="hidden" ref={audioRef} data-tutorial-welcome-audio preload="auto" src={`/mascots/tutorial-welcome/mascot-audio.m4a?v=${WELCOME_AUDIO_ASSET_VERSION}`} />
      </div>
      </div>
    </div>
  );
}

function TutorialChoiceScreen({ exiting, entering = false, onEnterComplete, onExitComplete, title, choices, t, onChoice }: { exiting: boolean; entering?: boolean; onEnterComplete?: () => void; onExitComplete?: () => void; title: string; choices: readonly (typeof TUTORIAL_CHOICES)[number][]; t: (key: TranslationKey, variables?: TranslationValues) => string; onChoice: (choice: (typeof TUTORIAL_CHOICES)[number], sourceButton: HTMLButtonElement) => void }) {
  const { locale } = useLocale();
  const useSuperWater = canUseSuperWater(locale);
  const displayText = (text: string) => formatSuperWaterText(locale, text);

  return (
    <div data-landing-tutorial data-landing-tutorial-choice-screen role="dialog" aria-modal="true" aria-label={title} className={cn("tutorial-origin-overlay fixed inset-0 z-[1000]", entering && "z-[1001]", exiting && "tutorial-origin-overlay--closing")}>
      <div aria-hidden="true" className="tutorial-origin-overlay__circle bg-background" onAnimationEnd={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.animationName === "tutorial-circle-screen-enter") onEnterComplete?.();
        if (exiting && event.animationName === "tutorial-circle-screen-exit") onExitComplete?.();
      }} />
      <div data-tutorial-choice-exit-viewport className="tutorial-origin-overlay__viewport flex min-h-[100dvh] flex-col overflow-hidden px-4 py-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-foreground">
      <h2 className={cn("tutorial-origin-overlay__item shrink-0 py-3 text-center text-4xl font-bold text-foreground", useSuperWater && "font-super-water")} style={{ animationDelay: exiting ? "0ms" : "520ms" }}>
        {formatSuperWaterUppercaseText(locale, title)}
      </h2>
      <div className="grid min-h-0 flex-1 grid-rows-3 gap-3 py-5">
        {choices.map((choice, index) => <button key={choice.key} type="button" disabled={exiting || entering} data-landing-tutorial-choice data-tutorial-choice={choice.key} onClick={(event) => { vibrate("tutorial-next"); onChoice(choice, event.currentTarget); }} className={cn(
          "tutorial-origin-overlay__item group flex min-h-0 w-full items-center gap-4 rounded-2xl border border-transparent px-5 text-left shadow-sm transition-[transform,filter] duration-500 ease-[cubic-bezier(0.85,0,0.15,1)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:pointer-events-none",
          choice.key === "random" && "bg-[#f59e0b] text-[#332417]",
          choice.key === "custom" && "bg-[#c026d3] text-white",
          choice.key === "groups" && "bg-[#84cc16] text-[#202c16]",
        )} style={{ animationDelay: exiting ? `${160 * (index + 1)}ms` : `${590 + index * 70}ms` }}>
          <Image src={choice.icon} alt="" aria-hidden="true" width={76} height={76} className="size-[clamp(3.5rem,18vw,5rem)] shrink-0 object-contain transition-transform duration-500 ease-[cubic-bezier(0.85,0,0.15,1)] group-hover:scale-105" />
          <span className="min-w-0"><span className={cn("block text-2xl font-bold leading-none", useSuperWater && "font-super-water")}>{displayText(t(choice.titleKey))}</span></span>
        </button>)}
      </div>
      </div>
    </div>
  );
}

function TutorialMessageScreen({ exiting, message, nextLabel, onNext }: { exiting: boolean; message: string; nextLabel: string; onNext: () => void }) {
  const { locale } = useLocale();
  const useSuperWater = canUseSuperWater(locale);

  return (
    <div data-landing-tutorial data-landing-tutorial-message-screen role="dialog" aria-modal="true" aria-label={message} className={cn("tutorial-origin-overlay fixed inset-0 z-[1000]", exiting && "tutorial-origin-overlay--closing")}>
      <div aria-hidden="true" className="tutorial-origin-overlay__circle bg-black/80" />
      <div className="tutorial-origin-overlay__viewport flex min-h-[100dvh] items-center justify-center px-5 text-center">
        <div className="flex w-full max-w-[20rem] flex-col items-center">
          <div data-tutorial-message-callout data-tutorial-message-exit={exiting ? "true" : undefined} className="tutorial-origin-overlay__item relative w-full pl-20" style={{ animationDelay: exiting ? "0ms" : "520ms" }}>
            <Image aria-hidden="true" alt="" data-tutorial-callout-mascot data-tutorial-message-exit-part="character" className="pointer-events-none absolute -left-5 top-8 z-10 h-auto w-24" height={512} priority src="/mascots/mascot5.webp" width={512} style={{ animationDelay: exiting ? "160ms" : undefined }} />
            <p data-landing-tutorial-message data-tutorial-message-exit-part="bubble" className={cn("relative z-20 flex min-h-28 items-center rounded-lg bg-brand px-4 py-4 text-center text-lg font-semibold leading-snug text-white shadow-sm", useSuperWater && "font-super-water")} style={{ animationDelay: exiting ? "0ms" : undefined }}><TutorialMessageTail />{formatSuperWaterText(locale, message)}</p>
          </div>
          <button type="button" data-landing-tutorial-next data-tutorial-message-exit data-tutorial-message-exit-part="button" onClick={() => { vibrate("tutorial-next"); onNext(); }} disabled={exiting} className={cn("tutorial-origin-overlay__item mt-12 h-14 w-[calc(100%-4rem)] translate-y-[30px] rounded-lg bg-brand text-lg font-bold text-brand-foreground shadow-sm transition-[background-color,transform] duration-300 hover:bg-brand-hover active:scale-[0.98] disabled:pointer-events-none focus:outline-none focus-visible:outline-none", useSuperWater && "font-super-water")} style={{ animationDelay: exiting ? "320ms" : "660ms" }}>{formatSuperWaterText(locale, nextLabel)}</button>
        </div>
      </div>
    </div>
  );
}

function TutorialLayerMessageScreen({ message, exiting }: { message: string; exiting: boolean }) {
  const { locale } = useLocale();
  const useSuperWater = canUseSuperWater(locale);

  return (
    <div data-testid="tutorial-layer-message" data-landing-tutorial data-landing-tutorial-layer-message-screen role="dialog" aria-modal="true" aria-label={message} aria-busy={exiting} className={cn("tutorial-origin-overlay fixed inset-0 z-[1000]", exiting && "tutorial-origin-overlay--closing")}>
      <div aria-hidden="true" className="tutorial-origin-overlay__circle bg-black/80" />
      <div className="tutorial-origin-overlay__viewport flex min-h-[100dvh] items-center justify-center px-5 text-center">
      <div className="tutorial-origin-overlay__item flex w-full max-w-[20rem] items-center justify-center" style={{ animationDelay: exiting ? "0ms" : "520ms" }}>
        <div className="relative w-full pl-20">
          <Image aria-hidden="true" alt="" data-tutorial-layer-message-character data-tutorial-callout-mascot className="pointer-events-none absolute -left-5 top-8 z-10 h-auto w-24" height={512} priority src="/mascots/mascot5.webp" width={512} />
          <p data-tutorial-layer-message-bubble data-landing-tutorial-layer-message className={cn("relative z-20 flex min-h-28 items-center rounded-lg bg-brand px-4 py-4 text-center text-lg font-semibold leading-snug text-white shadow-sm", useSuperWater && "font-super-water")}><TutorialMessageTail />{formatSuperWaterText(locale, message)}</p>
        </div>
      </div>
      </div>
    </div>
  );
}

function TutorialTransitionScreen() {
  return <div data-landing-tutorial data-landing-tutorial-transition aria-busy="true" aria-hidden="true" className="fixed inset-0 z-[1000] min-h-[100dvh] touch-none bg-transparent" />;
}

function TutorialStartScreen() {
  return <div aria-busy="true" aria-label="Starting tutorial" data-landing-tutorial-starting role="status" className="fixed inset-0 z-[1000] min-h-[100dvh] touch-none bg-transparent" />;
}

function TutorialMessageTail() {
  return (
    <svg
      aria-hidden="true"
      data-tutorial-message-tail
      className="pointer-events-none absolute -left-[22px] bottom-5 z-30 h-8 w-6 overflow-visible"
      viewBox="0 0 24 32"
    >
      <path d="M24 0L0 16L24 32Z" fill="var(--brand)" />
      <path
        data-tutorial-message-tail-outline
        d="M20 1.5L1.5 16L20 30.5"
        fill="none"
        stroke="#000"
        strokeLinecap="butt"
        strokeLinejoin="round"
        strokeWidth="3"
      />
    </svg>
  );
}

function TutorialArrow({ position }: { position: SpotlightPosition }) {
  const [imageLoaded, setImageLoaded] = useState(false);
  const arrowDirection = position.arrowDirection;
  const arrowCenterX = position.centerX + position.arrowOffsetX;
  const arrowWidth = TUTORIAL_ARROW_IMAGE_WIDTH * TUTORIAL_ARROW_SCALE;
  const arrowTipY = position.arrowEndY + arrowDirection * TUTORIAL_ARROW_TIP_OFFSET;
  const arrowCenterY = arrowTipY - arrowDirection * arrowWidth / 2;

  return <Image
    aria-hidden="true"
    alt=""
    data-tutorial-arrow-image
    data-tutorial-arrow-anchor-y={position.arrowEndY}
    data-tutorial-arrow-direction={arrowDirection > 0 ? "down" : "up"}
    data-tutorial-arrow-offset-x={position.arrowOffsetX}
    data-tutorial-arrow-tip-offset={arrowDirection * TUTORIAL_ARROW_TIP_OFFSET}
    data-tutorial-arrow-tip-y={arrowTipY}
    className="tutorial-arrow-image pointer-events-none absolute z-10 h-auto"
    height={TUTORIAL_ARROW_SOURCE_HEIGHT}
    onLoad={() => setImageLoaded(true)}
    src="/mascots/tutorial-welcome/arrow.webp"
    style={{
      left: arrowCenterX,
      top: arrowCenterY,
      width: arrowWidth,
      animationPlayState: imageLoaded ? "running" : "paused",
      "--tutorial-arrow-rest-top": `${arrowCenterY}px`,
      "--tutorial-arrow-rotation": `${arrowDirection * 90}deg`,
    } as CSSProperties}
    width={TUTORIAL_ARROW_SOURCE_WIDTH}
  />;
}

function isLandingPageReady() {
  if (typeof document === "undefined") return false;

  const landingDashboard = document.querySelector<HTMLElement>("[data-mobile-landing-dashboard]");
  if (!landingDashboard || !isRenderedElement(landingDashboard)) return false;

  if (document.documentElement.dataset.routeTransition) return false;

  return ![
    "[data-mobile-gateway-bootstrap]",
    "[data-app-image-cache-gate]",
    "[data-mobile-auth-gateway]",
    "[data-mobile-subscription-offer]",
  ].some((selector) =>
    Array.from(document.querySelectorAll<HTMLElement>(selector)).some(isRenderedElement),
  );
}

function isRenderedElement(element: HTMLElement) {
  if (element.getAttribute("aria-hidden") === "true") return false;
  const style = window.getComputedStyle(element);
  return style.display !== "none" && style.visibility !== "hidden";
}

function findVisibleElement(selector: string) {
  return Array.from(document.querySelectorAll(selector)).find((element) => {
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    for (let current: Element | null = element; current; current = current.parentElement) {
      const style = window.getComputedStyle(current);
      if (current.getAttribute("aria-hidden") === "true" || style.display === "none" || style.visibility === "hidden") return false;
    }
    return true;
  }) ?? null;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}
