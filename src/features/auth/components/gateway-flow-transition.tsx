"use client";

import type { ReactNode } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export const GATEWAY_FLOW_EXIT_DURATION_MS = 360;
const GATEWAY_FLOW_EXIT_FALLBACK_BUFFER_MS = 50;

function parseCssTimeMs(value: string): number | null {
  const normalizedValue = value.trim();
  if (!normalizedValue) return null;

  const numericValue = Number.parseFloat(normalizedValue);
  if (!Number.isFinite(numericValue)) return null;
  if (normalizedValue.endsWith("ms")) return numericValue;
  if (normalizedValue.endsWith("s")) return numericValue * 1000;
  return null;
}

function getAnimationFallbackDurationMs(element: HTMLElement): number {
  const computedStyle = window.getComputedStyle(element);
  if (computedStyle.animationName === "none") return 0;

  const durations = computedStyle.animationDuration.split(",").map(parseCssTimeMs);
  const delays = computedStyle.animationDelay.split(",").map(parseCssTimeMs);
  if (durations.some((duration) => duration === null) || delays.some((delay) => delay === null)) {
    return GATEWAY_FLOW_EXIT_DURATION_MS + GATEWAY_FLOW_EXIT_FALLBACK_BUFFER_MS;
  }

  const animationCount = Math.max(durations.length, delays.length);
  const longestAnimationMs = Array.from({ length: animationCount }, (_, index) => {
    const duration = durations[index % durations.length] ?? 0;
    const delay = delays[index % delays.length] ?? 0;
    return Math.max(0, duration + delay);
  }).reduce((longest, current) => Math.max(longest, current), 0);

  return longestAnimationMs + GATEWAY_FLOW_EXIT_FALLBACK_BUFFER_MS;
}

function getLongestFlowAnimationTarget(container: HTMLElement): HTMLElement | null {
  const flowItems = Array.from(container.querySelectorAll<HTMLElement>("[data-gateway-flow-item]"));
  if (flowItems.length === 0) return null;

  return flowItems.reduce((longest, current) => {
    if (!longest) return current;
    return getAnimationFallbackDurationMs(current) > getAnimationFallbackDurationMs(longest)
      ? current
      : longest;
  }, null as HTMLElement | null);
}

export type GatewayFlowPhase = "enter" | "exit";
export type GatewayFlowDirection = "forward" | "backward";

export function GatewayFlowTransition({
  children,
  transitionKey,
  direction = "forward",
  forceExit = false,
  className,
  onCommit,
  onPhaseChange,
}: {
  children: ReactNode;
  transitionKey: string;
  direction?: GatewayFlowDirection;
  forceExit?: boolean;
  className?: string;
  onCommit: () => void;
  onPhaseChange: (phase: GatewayFlowPhase) => void;
}) {
  const [displayedChildren, setDisplayedChildren] = useState(children);
  const [displayedKey, setDisplayedKey] = useState(transitionKey);
  const [backwardEntrySettled, setBackwardEntrySettled] = useState(false);
  const childrenRef = useRef(children);
  const transitionKeyRef = useRef(transitionKey);
  const committedChildrenRef = useRef(children);
  const transitionElementRef = useRef<HTMLDivElement | null>(null);
  const onCommitRef = useRef(onCommit);
  const onPhaseChangeRef = useRef(onPhaseChange);

  const phase: GatewayFlowPhase = forceExit || transitionKey !== displayedKey ? "exit" : "enter";
  const transitionClass = phase === "exit"
    ? "gateway-flow-transition--exit"
    : direction === "backward" && backwardEntrySettled
      ? "gateway-flow-transition--settled"
      : "gateway-flow-transition--enter";

  useLayoutEffect(() => {
    childrenRef.current = children;
    transitionKeyRef.current = transitionKey;
    onCommitRef.current = onCommit;
    onPhaseChangeRef.current = onPhaseChange;

    // Keep the last stable screen synchronized with local selection state.
    // Otherwise the exit animation can briefly render the first version of
    // that screen, making a different option look selected even though the
    // submitted value is still correct.
    if (!forceExit && transitionKey === displayedKey && committedChildrenRef.current !== children) {
      committedChildrenRef.current = children;
      setDisplayedChildren(children);
    }
  }, [children, displayedKey, forceExit, onCommit, onPhaseChange, transitionKey]);

  useEffect(() => {
    if (forceExit) {
      onPhaseChangeRef.current("exit");
      return;
    }

    if (transitionKey === displayedKey) return;

    setBackwardEntrySettled(false);
    onPhaseChangeRef.current("exit");

    const transitionElement = transitionElementRef.current;
    const exitingScreen = transitionElement?.querySelector<HTMLElement>(
      "[data-gateway-flow-screen-exit]",
    ) ?? null;
    const animationTarget = exitingScreen ?? (
      transitionElement ? getLongestFlowAnimationTarget(transitionElement) : null
    );
    let hasCommitted = false;
    let fallbackTimer: number | undefined;

    const commitTransition = () => {
      if (hasCommitted) return;
      hasCommitted = true;
      if (fallbackTimer !== undefined) window.clearTimeout(fallbackTimer);
      animationTarget?.removeEventListener("animationend", handleAnimationEnd);

      const nextChildren = childrenRef.current;
      committedChildrenRef.current = nextChildren;
      setDisplayedChildren(nextChildren);
      setDisplayedKey(transitionKeyRef.current);
      onCommitRef.current();
      onPhaseChangeRef.current("enter");
    };

    const handleAnimationEnd = (event: Event) => {
      const animationEvent = event as AnimationEvent;
      if (
        event.target !== animationTarget ||
        animationEvent.animationName !== (direction === "backward" ? "gateway-flow-item-enter" : "gateway-flow-item-exit")
      ) {
        return;
      }

      commitTransition();
    };

    animationTarget?.addEventListener("animationend", handleAnimationEnd);
    fallbackTimer = window.setTimeout(
      commitTransition,
      animationTarget
        ? Math.max(GATEWAY_FLOW_EXIT_DURATION_MS, getAnimationFallbackDurationMs(animationTarget))
        : GATEWAY_FLOW_EXIT_DURATION_MS,
    );

    return () => {
      if (fallbackTimer !== undefined) window.clearTimeout(fallbackTimer);
      animationTarget?.removeEventListener("animationend", handleAnimationEnd);
    };
  }, [direction, displayedKey, forceExit, transitionKey]);

  useEffect(() => {
    if (
      forceExit ||
      direction !== "backward" ||
      transitionKey !== displayedKey ||
      backwardEntrySettled
    ) return;

    const transitionElement = transitionElementRef.current;
    if (!transitionElement) return;

    const duration = getLongestFlowAnimationTarget(transitionElement);
    const settleTimer = window.setTimeout(
      () => setBackwardEntrySettled(true),
      duration
        ? Math.max(GATEWAY_FLOW_EXIT_DURATION_MS, getAnimationFallbackDurationMs(duration))
        : GATEWAY_FLOW_EXIT_DURATION_MS,
    );

    return () => window.clearTimeout(settleTimer);
  }, [backwardEntrySettled, direction, displayedKey, forceExit, transitionKey]);

  return (
    <div
      ref={transitionElementRef}
      className={cn(
        "gateway-flow-transition",
        className,
        transitionClass,
      )}
      data-gateway-flow-phase={phase}
      data-gateway-flow-direction={direction}
      data-backward-entry-settled={backwardEntrySettled ? "true" : undefined}
    >
      {phase === "exit" ? displayedChildren : children}
    </div>
  );
}
