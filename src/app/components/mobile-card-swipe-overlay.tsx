"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type AnimationEvent as ReactAnimationEvent, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";
import { Check, MessageCircleQuestion, X } from "lucide-react";
import { CardGrammarDetailsButton, CardGrammarDetailsOverlay } from "@/features/cards/components/card-grammar-details-overlay";
import { useAskOverlay } from "@/features/ask/components/ask-overlay-provider";
import { useRequireAuthAction } from "@/features/auth/auth-client";
import { VocabularyCardView } from "@/features/cards/components/vocabulary-card-view";
import { takeRandomCardsInTierOrder } from "@/app/components/mobile-card-swipe-deck";
import {
  getCardSwipeTierRepeatCounts,
  recordCardSwipeTierAdded,
  type TierRepeatCounts,
} from "@/features/cards/card-swipe-tier-behavior";
import { cancelCardPronunciation } from "@/features/cards/card-pronunciation-client";
import { getCardDefinition } from "@/data/card-definitions";
import { getStudyLocale } from "@/features/cards/card-localization";
import { useInventoryStore } from "@/features/inventory/inventory-store";
import { countActiveCardsForLanguage } from "@/features/inventory/active-card-limits";
import { useLocale, useT } from "@/i18n/locale-provider";
import { canUseSuperWater, formatSuperWaterText } from "@/lib/super-water";
import { cn } from "@/lib/utils";
import { vibrate } from "@/lib/vibration";
import {
  dispatchTutorialCardLayerAddAttempted,
  TUTORIAL_CARD_LAYER_PROMPT_CHANGED_EVENT,
  type TutorialCardLayerPromptChangedDetail,
} from "@/features/tutorial/tutorial-card-session";
import { useTutorialStore } from "@/features/tutorial/tutorial-store";
import { useTutorialCardCloseGuidance } from "@/features/tutorial/use-tutorial-card-close-guidance";
import { MobileEmptyDeckPointer } from "@/app/components/mobile-empty-deck-pointer";
import type { LanguageCode, LimitErrorCode, VocabularyCard } from "@/types/domain";

const THRESHOLD = 112;
const DEMO_KEY = "foxiesdeck:card-swipe-demo:shown";
const CARD_FRAME_CORNER_RADIUS = "12% / 8.5%";
const DEMO_START_DELAY = 1000;
const DEMO_SIDE_HOLD = 1800;
const CARD_ENTRY_ANIMATION_FALLBACK_MS = 1400;
const TUTORIAL_PROMPT_WAIT_FALLBACK_MS = 10_000;
const TUTORIAL_LATER_PROMPT_WAIT_FALLBACK_MS = 1_500;
const CARD_EXIT_DURATION = 320;
const INCOMING_ENTRY_DURATION = 260;
const INCOMING_START_OFFSET = 180;
const OFFSCREEN_SIDE_OFFSET = 80;
const PRELOAD_DECK_SIZE = 5;
const OVERLAY_EXIT_DURATION = 1200;

type SwipeDirection = "skip" | "add";
type IncomingState = "idle" | "waiting" | "teleporting" | "preparing" | "entering";

export function MobileCardSwipeOverlay({ open, language, onClose, onSubscriptionLimitReached }: { open: boolean; language: LanguageCode; onClose: () => void; onSubscriptionLimitReached?: (errorCode: LimitErrorCode) => void }) {
  const { locale } = useLocale();
  const t = useT();
  const { openAsk } = useAskOverlay();
  const requireAuth = useRequireAuthAction();
  const showTutorialClosePointer = useTutorialCardCloseGuidance("draw-cards");
  const tutorialActive = useTutorialStore((state) => state.active);
  const tutorialCompleted = useTutorialStore((state) => state.completed);
  const tutorialStep = useTutorialStore((state) => state.step);
  const tutorialTestMode = useTutorialStore((state) => state.testMode);
  const inventory = useInventoryStore((state) => state.cards);
  const activeCardLimit = useInventoryStore((state) => state.activeCardLimit);
  const addCard = useInventoryStore((state) => state.addCard);
  const ownerUserId = useInventoryStore((state) => state.ownerUserId);
  const [deck, setDeck] = useState<VocabularyCard[]>([]);
  const [demoX, setDemoX] = useState(0);
  const [swipeFeedback, setSwipeFeedback] = useState<SwipeDirection | null>(null);
  const [locked, setLocked] = useState(false);
  const [demoActive, setDemoActive] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [outgoing, setOutgoing] = useState<{ card: VocabularyCard; direction: SwipeDirection; active: boolean; x: number; rotation: number } | null>(null);
  const [incoming, setIncoming] = useState<IncomingState>("idle");
  const [incomingDirection, setIncomingDirection] = useState<SwipeDirection | null>(null);
  const [completedSwipes, setCompletedSwipes] = useState(0);
  const [mounted, setMounted] = useState(open);
  const [entered, setEntered] = useState(false);
  const [cardEntranceComplete, setCardEntranceComplete] = useState(false);
  const [grammarDetailsOpen, setGrammarDetailsOpen] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const mainCardRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const swipeFeedbackRef = useRef<SwipeDirection | null>(null);
  const swipeAnimationActiveRef = useRef(false);
  const swipeInteractionActiveRef = useRef(false);
  const cardEntranceCompleteRef = useRef(false);
  const sessionSeenIdsRef = useRef(new Set<string>());
  const swipeExitTimerRef = useRef<number | null>(null);
  const swipeEntryTimerRef = useRef<number | null>(null);
  const nextTierIndexRef = useRef(0);
  const dragPosition = useRef({ x: 0, y: 0 });
  const queuedDragPosition = useRef({ x: 0, y: 0 });
  const dragFrame = useRef<number | null>(null);
  const card = deck[0]?.language === language ? deck[0] : null;
  const definition = card ? getCardDefinition(card, getStudyLocale(card.language, locale)) : null;
  const usedIds = useMemo(() => new Set(inventory.map((item) => item.cardId)), [inventory]);

  useEffect(() => () => {
    if (swipeExitTimerRef.current !== null) window.clearTimeout(swipeExitTimerRef.current);
    if (swipeEntryTimerRef.current !== null) window.clearTimeout(swipeEntryTimerRef.current);
  }, []);

  const completeCardEntrance = useCallback(() => {
    if (cardEntranceCompleteRef.current) return;
    cardEntranceCompleteRef.current = true;
    setCardEntranceComplete(true);
  }, []);

  const handleCardEntranceAnimationEnd = useCallback((event: ReactAnimationEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.animationName !== "card-swipe-overlay-enter-from-bottom") return;
    completeCardEntrance();
  }, [completeCardEntrance]);

  useEffect(() => {
    if (open) {
      let enterFrame: number | null = null;
      const mountFrame = window.requestAnimationFrame(() => {
        setEntered(false);
        setMounted(true);
        enterFrame = window.requestAnimationFrame(() => setEntered(true));
      });

      return () => {
        window.cancelAnimationFrame(mountFrame);
        if (enterFrame) window.cancelAnimationFrame(enterFrame);
      };
    }

    const exitFrame = window.requestAnimationFrame(() => setEntered(false));
    const timer = window.setTimeout(() => setMounted(false), OVERLAY_EXIT_DURATION);

    return () => {
      window.cancelAnimationFrame(exitFrame);
      window.clearTimeout(timer);
    };
  }, [open]);

  useEffect(() => () => {
    if (dragFrame.current !== null) {
      window.cancelAnimationFrame(dragFrame.current);
    }
  }, []);

  useEffect(() => {
    if (!open) return;

    sessionSeenIdsRef.current.clear();
    const resetTimer = window.setTimeout(() => {
      setDeck([]);
      nextTierIndexRef.current = 0;
      setOutgoing(null);
      setIncoming("idle");
      setIncomingDirection(null);
      setGrammarDetailsOpen(false);
      setSwipeFeedback(null);
      setLocked(false);
      setDragging(false);
      setCompletedSwipes(0);
      cardEntranceCompleteRef.current = false;
      setCardEntranceComplete(false);
    }, 0);

    return () => window.clearTimeout(resetTimer);
  }, [language, open, ownerUserId]);

  useEffect(() => {
    if (!open || !entered) return;

    // The CSS card entrance has an 820ms delay and a 480ms duration. This
    // safety timer still releases the tutorial on reduced-motion/device edge
    // cases where an animationend event is not delivered.
    const timer = window.setTimeout(completeCardEntrance, CARD_ENTRY_ANIMATION_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [completeCardEntrance, entered, language, open]);

  const loadDeck = useCallback(async () => {
    const currentDeck = deck;
    const needed = PRELOAD_DECK_SIZE - currentDeck.length;
    if (needed <= 0) return;

    const repository = await import("@/features/cards/card-repository").catch(() => null);
    if (!repository) return;
    const { localCardRepository } = repository;

    const excludedIds = new Set([
      ...usedIds,
      ...sessionSeenIdsRef.current,
      ...currentDeck.flatMap((candidate) => [candidate.sourceKey, candidate.id]),
    ]);
    const choices = localCardRepository
      .list({ language })
      .filter((candidate) => !excludedIds.has(candidate.sourceKey) && !excludedIds.has(candidate.id));
    let tierRepeatCounts: TierRepeatCounts | undefined;
    try {
      tierRepeatCounts = typeof window === "undefined"
        ? undefined
        : getCardSwipeTierRepeatCounts(window.localStorage, ownerUserId, language);
    } catch {
      tierRepeatCounts = undefined;
    }
    const { cards: additions, nextTierIndex } = takeRandomCardsInTierOrder(
      choices,
      needed,
      nextTierIndexRef.current,
      Math.random,
      tierRepeatCounts,
    );

    if (additions.length > 0) {
      nextTierIndexRef.current = nextTierIndex;
      setDeck((current) => {
        const deckIsUnchanged = current.length === currentDeck.length
          && current.every((candidate, index) => candidate === currentDeck[index]);
        return deckIsUnchanged ? [...current, ...additions] : current;
      });
    }
  }, [deck, language, ownerUserId, usedIds]);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;

    const tutorialFlowActive = (tutorialActive || tutorialTestMode) && !tutorialCompleted;

    // The regular swipe hint is one-time, but tutorial openings need their own
    // hint every time so users can see the interaction during onboarding.
    if (!tutorialFlowActive && window.localStorage.getItem(DEMO_KEY)) return;

    const timers: number[] = [];
    if (tutorialFlowActive) {
      timers.push(window.setTimeout(() => {
        setDemoX(0);
        setDemoActive(false);
        setLocked(false);
      }, 0));
    }

    let promptWaitTimer: number | null = null;
    let promptChangedHandler: ((event: Event) => void) | null = null;
    let demoStarted = false;

    const startDemo = (startImmediately = false) => {
      if (demoStarted) return;
      demoStarted = true;
      if (promptWaitTimer !== null) window.clearTimeout(promptWaitTimer);
      promptWaitTimer = null;
      if (promptChangedHandler) {
        window.removeEventListener(TUTORIAL_CARD_LAYER_PROMPT_CHANGED_EVENT, promptChangedHandler);
        promptChangedHandler = null;
      }
      const firstSwipeDelay = startImmediately ? 0 : DEMO_START_DELAY;
      timers.push(
        window.setTimeout(() => { setLocked(true); setDemoActive(true); setDragging(false); start.current = null; setDemoX(0); }, 0),
        window.setTimeout(() => setDemoX(-THRESHOLD - 12), firstSwipeDelay),
        window.setTimeout(() => setDemoX(THRESHOLD + 12), firstSwipeDelay + DEMO_SIDE_HOLD),
        window.setTimeout(() => setDemoX(0), firstSwipeDelay + DEMO_SIDE_HOLD * 2),
        window.setTimeout(() => {
          if (!tutorialTestMode) window.localStorage.setItem(DEMO_KEY, "1");
          setDemoActive(false);
          setLocked(false);
        }, firstSwipeDelay + DEMO_SIDE_HOLD * 2 + 500),
      );
    };

    const shouldWaitForTutorialPrompt = tutorialFlowActive;

    if (!shouldWaitForTutorialPrompt) {
      startDemo();
    } else {
      let promptWasShown = Boolean(document.querySelector("[data-landing-tutorial-layer-message-screen]"));
      promptChangedHandler = (event) => {
        const detail = (event as CustomEvent<TutorialCardLayerPromptChangedDetail>).detail;
        if (detail?.layer !== "draw-cards") return;

        if (detail.active) {
          promptWasShown = true;
          if (promptWaitTimer !== null) window.clearTimeout(promptWaitTimer);
          promptWaitTimer = null;
          return;
        }

        if (promptWasShown) startDemo(true);
      };
      window.addEventListener(TUTORIAL_CARD_LAYER_PROMPT_CHANGED_EVENT, promptChangedHandler);
      promptWaitTimer = window.setTimeout(() => {
        if (!promptWasShown) startDemo();
      }, tutorialStep === 0 ? TUTORIAL_PROMPT_WAIT_FALLBACK_MS : TUTORIAL_LATER_PROMPT_WAIT_FALLBACK_MS);
    }

    return () => {
      if (promptWaitTimer !== null) window.clearTimeout(promptWaitTimer);
      if (promptChangedHandler) window.removeEventListener(TUTORIAL_CARD_LAYER_PROMPT_CHANGED_EVENT, promptChangedHandler);
      timers.forEach(window.clearTimeout);
    };
  }, [open, tutorialActive, tutorialCompleted, tutorialStep, tutorialTestMode]);

  function finish(direction: SwipeDirection) {
    if (!card || locked) return;

    if (
      direction === "add" &&
      activeCardLimit !== null &&
      countActiveCardsForLanguage(inventory, language) >= activeCardLimit
    ) {
      resetDrag();
      onSubscriptionLimitReached?.("free_active_card_limit");
      return;
    }

    sessionSeenIdsRef.current.add(card.sourceKey);
    sessionSeenIdsRef.current.add(card.id);

    if (direction === "add") {
      dispatchTutorialCardLayerAddAttempted({ layer: "draw-cards", count: 1 });
      scheduleTierBehaviorRecord(card.tier);
    }

    if (direction === "skip") {
      cancelCardPronunciation(card.sourceKey);
    }

    const currentPosition = dragPosition.current;
    const currentRotation = currentPosition.x / 18 + currentPosition.y / 90;

    vibrate(direction === "add" ? "correct" : "incorrect");

    cancelPendingDragFrame();
    swipeInteractionActiveRef.current = false;
    swipeAnimationActiveRef.current = true;
    const addedCardId = direction === "add" ? card.sourceKey : null;
    dragPosition.current = { x: 0, y: 0 };
    queuedDragPosition.current = { x: 0, y: 0 };
    swipeFeedbackRef.current = null;
    flushSync(() => {
      setLocked(true);
      setDragging(false);
      setOutgoing({ card, direction, active: false, x: currentPosition.x, rotation: currentRotation });
      setDeck((current) => current.slice(1));
      setCompletedSwipes((count) => count + 1);
      setIncoming("preparing");
      setIncomingDirection(direction);
      setSwipeFeedback(null);
    });

    // The new keyed card must first be laid out at its lower, transparent pose.
    // Without this forced style calculation, mobile WebViews can merge the two
    // states and skip the entry transition entirely.
    void mainCardRef.current?.offsetHeight;

    window.requestAnimationFrame(() => {
      setOutgoing((current) => current ? { ...current, active: true } : null);
      swipeExitTimerRef.current = window.setTimeout(() => {
        swipeExitTimerRef.current = null;
        // Commit the accepted card only after the outgoing card has completed
        // its 320ms exit, and start the next card's entrance immediately
        // afterwards. Persistence itself remains detached from the UI.
        if (addedCardId) scheduleCardAddInBackground(addedCardId);
        setOutgoing(null);
        setIncoming("entering");
        swipeEntryTimerRef.current = window.setTimeout(() => {
          swipeEntryTimerRef.current = null;
          setIncoming("idle");
          setIncomingDirection(null);
          swipeAnimationActiveRef.current = false;
          setLocked(false);
        }, INCOMING_ENTRY_DURATION);
      }, CARD_EXIT_DURATION);
    });
  }

  function handleAskClick() {
    if (!card) return;
    const nextPath = `/ask/${card.language}?term=${encodeURIComponent(card.term)}`;
    requireAuth(() => {
      onClose();
      openAsk({ contextLanguage: card.language, initialTerm: card.term });
    }, { nextPath });
  }

  useEffect(() => {
    if (!open || deck.length >= PRELOAD_DECK_SIZE || (locked && !demoActive)) return;
    const timer = window.setTimeout(() => { void loadDeck(); }, 0);
    return () => window.clearTimeout(timer);
  }, [deck.length, demoActive, open, locked, loadDeck]);

  function resetDrag() {
    cancelPendingDragFrame();
    swipeInteractionActiveRef.current = false;
    start.current = null;
    dragPosition.current = { x: 0, y: 0 };
    queuedDragPosition.current = { x: 0, y: 0 };
    swipeFeedbackRef.current = null;
    setSwipeFeedback(null);
    setDragging(false);

    const cardElement = mainCardRef.current;
    if (!cardElement) return;

    cardElement.style.transition = "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)";
    cardElement.style.transform = "translate3d(0, 0, 0) rotate(0deg)";
    window.setTimeout(() => {
      if (mainCardRef.current !== cardElement) return;
      cardElement.style.removeProperty("transition");
      cardElement.style.removeProperty("transform");
    }, 280);
  }

  function cancelPendingDragFrame() {
    if (dragFrame.current !== null) {
      window.cancelAnimationFrame(dragFrame.current);
      dragFrame.current = null;
    }
  }

  function scheduleCardAddInBackground(cardId: string) {
    void Promise.resolve(addCard(cardId))
      .then((result) => {
        if (result.limitReached) {
          onSubscriptionLimitReached?.("free_active_card_limit");
        }
      })
      .catch(() => undefined);
  }

  function scheduleTierBehaviorRecord(tier: VocabularyCard["tier"]) {
    const record = () => {
      try {
        recordCardSwipeTierAdded(window.localStorage, ownerUserId, language, tier);
      } catch {
        // Storage access must never interrupt the swipe interaction.
      }
    };

    if (typeof queueMicrotask === "function") {
      queueMicrotask(record);
    } else {
      window.setTimeout(record, 0);
    }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!start.current || locked) return;

    const nextPosition = {
      x: event.clientX - start.current.x,
      y: event.clientY - start.current.y,
    };
    dragPosition.current = nextPosition;
    queuedDragPosition.current = nextPosition;

    if (dragFrame.current !== null) return;

    dragFrame.current = window.requestAnimationFrame(() => {
      dragFrame.current = null;
      const position = queuedDragPosition.current;
      const nextFeedback = position.x <= -THRESHOLD ? "skip" : position.x >= THRESHOLD ? "add" : null;

      if (swipeFeedbackRef.current !== nextFeedback) {
        swipeFeedbackRef.current = nextFeedback;
        setSwipeFeedback(nextFeedback);
      }

      const cardElement = mainCardRef.current;
      if (cardElement) {
        cardElement.style.transform = getCardTransform(position.x, position.y);
      }
    });
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.target instanceof Element && event.target.closest("button")) return;
    if (locked) return;

    swipeInteractionActiveRef.current = true;
    start.current = { x: event.clientX, y: event.clientY };
    dragPosition.current = { x: 0, y: 0 };
    queuedDragPosition.current = { x: 0, y: 0 };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.style.transition = "none";
  }

  function finishDrag() {
    const { x } = dragPosition.current;
    start.current = null;

    if (x >= THRESHOLD) {
      finish("add");
      return;
    }

    if (x <= -THRESHOLD) {
      finish("skip");
      return;
    }

    resetDrag();
  }

  function handlePointerUp() {
    if (!start.current) return;
    finishDrag();
  }

  if (!mounted) return null;
  const leftActive = swipeFeedback === "skip" || demoX <= -THRESHOLD;
  const rightActive = swipeFeedback === "add" || demoX >= THRESHOLD;
  const incomingIsHidden = incoming === "waiting" || incoming === "teleporting" || incoming === "preparing";
  const incomingX = incoming === "teleporting"
    ? incomingDirection === "add" ? window.innerWidth + OFFSCREEN_SIDE_OFFSET : -window.innerWidth - OFFSCREEN_SIDE_OFFSET
    : 0;
  const incomingY = incoming === "idle" || incoming === "entering" ? 0 : INCOMING_START_OFFSET;
  const mainCardStyle: CSSProperties | undefined = incoming === "idle"
    ? demoActive ? { transform: getCardTransform(demoX, 0) } : undefined
    : { transform: `translate3d(${incomingX}px, ${incomingY}px, 0) rotate(0deg)`, opacity: incomingIsHidden ? 0 : 1 };
  const overlayPhase = open ? entered ? "open" : "opening" : "exiting";
  const shouldRenderCard = card && incoming !== "waiting" && incoming !== "teleporting";
  return <div role="dialog" aria-modal={open} aria-hidden={!open} inert={!open} data-mobile-hide-bottom-nav="true" data-tutorial-layer="draw-cards" data-vite-offline-allow-descendants="true" data-card-swipe-entry-complete={cardEntranceComplete} data-card-swipe-incoming-state={incoming} data-card-swipe-phase={overlayPhase} className={cn("card-swipe-overlay fixed inset-0 z-[70] flex flex-col bg-background px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] lg:hidden", entered && open ? "pointer-events-auto" : "pointer-events-none")}>
    <div data-card-swipe-part="header" className="relative z-[60] flex min-h-10 items-center justify-center">
      <p
        data-card-swipe-title
        className={cn(
          "pointer-events-none absolute inset-x-0 text-left text-xl font-bold leading-tight text-foreground",
          canUseSuperWater(locale) && "font-super-water",
        )}
      >
        {formatSuperWaterText(locale, t("cards.randomDrawTitle"))}
      </p>
      <button ref={closeButtonRef} type="button" onClick={onClose} aria-label={t("common.close")} data-mobile-back-close className="relative z-[70] ml-auto inline-flex size-10 pointer-events-auto items-center justify-center rounded-md text-foreground"><X className="size-7 stroke-[2.75]" /></button>
      <MobileEmptyDeckPointer
        enabled={open && showTutorialClosePointer}
        anchorRef={closeButtonRef}
        allowWithinBlockingLayer
      />
    </div>
    <div data-card-swipe-stage className="relative flex flex-1 -translate-y-8 items-center justify-center overflow-visible">
      <p data-card-swipe-part="instruction" className={cn("pointer-events-none absolute inset-x-5 top-14 z-30 text-center text-sm font-bold leading-snug text-foreground transition-[opacity,transform] duration-300 ease-out", completedSwipes >= 3 ? "-translate-y-2 opacity-0" : "translate-y-0 opacity-100")}>
        {t("cards.swipeInstruction")}
      </p>
      {shouldRenderCard ? <div data-card-swipe-part="card" onAnimationEnd={handleCardEntranceAnimationEnd} className="relative z-10 w-[72vw] max-w-[280px] translate-y-5">
        <div
          key={card.sourceKey}
          ref={mainCardRef}
          data-card-swipe-card
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={resetDrag}
          onLostPointerCapture={() => { if (start.current) resetDrag(); }}
          className={cn(
            "relative w-full touch-none will-change-transform",
            dragging && !demoActive ? "" : "transition-[transform,opacity] duration-[260ms] ease-out",
            locked && "pointer-events-none",
          )}
          style={mainCardStyle}
        >
          <div className="relative" data-card-swipe-face>
            <div data-card-swipe-state={leftActive ? "skip" : rightActive ? "add" : "idle"} className={cn("pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden transition-colors", leftActive ? "bg-red-500/85" : rightActive ? "bg-emerald-500/85" : "bg-transparent")} style={{ borderRadius: CARD_FRAME_CORNER_RADIUS }}>
              {leftActive ? <X className="size-24 stroke-[3.5] text-white" aria-hidden="true" /> : null}
              {rightActive ? <Check className="size-24 stroke-[3.5] text-white" aria-hidden="true" /> : null}
            </div>
            {leftActive ? <span className="absolute right-5 top-5 z-30 text-xl font-bold text-white">{t("cards.skip")}</span> : null}
            {rightActive ? <span className="absolute left-5 top-5 z-30 text-xl font-bold text-white">{t("cards.addToDeck")}</span> : null}
            <VocabularyCardView card={card} initialFace="front" face="front" flippable={false} showActions={false} frontFit frontContentScale={1.1} className="aspect-[3/4] min-h-0 w-full max-sm:aspect-[3/4] max-sm:min-h-0" />
          </div>
          <SwipeCardSupportingContent
            card={card}
            definition={definition}
            onOpenGrammar={() => setGrammarDetailsOpen(true)}
            onAsk={handleAskClick}
          />
        </div>
      </div> : null}
      {outgoing ? (
        <div
          data-card-swipe-outgoing
          className="pointer-events-none absolute z-20 w-[72vw] max-w-[280px] translate-y-5 will-change-transform transition-transform duration-[320ms] ease-out"
          style={{
            transform: outgoing.active
              ? `translate3d(${outgoing.x + (outgoing.direction === "add" ? window.innerWidth + OFFSCREEN_SIDE_OFFSET : -window.innerWidth - OFFSCREEN_SIDE_OFFSET)}px, 0, 0) rotate(${outgoing.rotation + (outgoing.direction === "add" ? 22 : -22)}deg)`
              : `translate3d(${outgoing.x}px, 0, 0) rotate(${outgoing.rotation}deg)`,
          }}
        >
          <div className="relative" data-card-swipe-face>
            <OutgoingSwipeFeedback direction={outgoing.direction} />
            <VocabularyCardView
              card={outgoing.card}
              initialFace="front"
              face="front"
              flippable={false}
              showActions={false}
              frontFit
              frontContentScale={1.1}
              className="aspect-[3/4] min-h-0 w-full max-sm:aspect-[3/4] max-sm:min-h-0"
            />
          </div>
          <SwipeCardSupportingContent
            card={outgoing.card}
            definition={getCardDefinition(outgoing.card, getStudyLocale(outgoing.card.language, locale))}
            onOpenGrammar={() => undefined}
            onAsk={() => undefined}
          />
        </div>
      ) : null}
    </div>
    {card ? <CardGrammarDetailsOverlay card={card} open={grammarDetailsOpen} nativeLocale={locale} onClose={() => setGrammarDetailsOpen(false)} /> : null}
  </div>;
}

function SwipeCardSupportingContent({
  card,
  definition,
  onOpenGrammar,
  onAsk,
}: {
  card: VocabularyCard;
  definition: string | null;
  onOpenGrammar: () => void;
  onAsk: () => void;
}) {
  const t = useT();
  const tierColor = `var(--tier-${card.tier.toLowerCase()})`;

  return (
    <div className="mt-2 flex w-full flex-col items-center gap-1.5" data-card-swipe-supporting-content>
      <div className="flex w-full items-center gap-2">
        <CardGrammarDetailsButton
          onClick={onOpenGrammar}
          offlineMessage="feature"
          data-vite-offline-message="feature"
          showIcon={false}
          className="h-11 min-w-0 flex-1 justify-center whitespace-nowrap rounded-full border-0 px-3 text-sm text-white shadow-none backdrop-blur-none hover:brightness-105"
          style={{ backgroundColor: tierColor, color: "#fff" }}
        />
        <button
          type="button"
          onClick={onAsk}
          aria-label={`${card.term} ${t("cards.ask")}`}
          title={t("cards.ask")}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-[var(--tier-a1)] transition-transform active:scale-95"
          style={{ color: tierColor }}
          data-card-swipe-ask
          data-vite-offline-message="feature"
        >
          <MessageCircleQuestion className="size-5" aria-hidden="true" />
        </button>
      </div>
      {definition ? (
        <p className="w-full px-1 text-center text-sm font-semibold leading-snug" style={{ color: tierColor }} data-card-swipe-definition>
          {definition}
        </p>
      ) : null}
    </div>
  );
}

function getCardTransform(x: number, y: number) {
  return `translate3d(${x}px, ${y}px, 0) rotate(${x / 18 + y / 90}deg)`;
}

function OutgoingSwipeFeedback({ direction }: { direction: SwipeDirection }) {
  const t = useT();
  const isAdding = direction === "add";

  return (
    <>
      <div
        data-card-swipe-outgoing-state={direction}
        className={cn(
          "absolute inset-0 z-20 flex items-center justify-center overflow-hidden",
          isAdding ? "bg-emerald-500/85" : "bg-red-500/85",
        )}
        style={{ borderRadius: CARD_FRAME_CORNER_RADIUS }}
      >
        {isAdding ? <Check className="size-24 stroke-[3.5] text-white" aria-hidden="true" /> : <X className="size-24 stroke-[3.5] text-white" aria-hidden="true" />}
      </div>
      <span className={cn("absolute top-5 z-30 text-xl font-bold text-white", isAdding ? "left-5" : "right-5")}>
        {t(isAdding ? "cards.addToDeck" : "cards.skip")}
      </span>
    </>
  );
}
