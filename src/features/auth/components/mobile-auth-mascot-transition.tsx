"use client";

import Image from "next/image";
import type { AnimationEvent } from "react";

export type MobileAuthMascotTransitionPhase =
  | "covering"
  | "covered"
  | "revealing"
  | "reverse-covering"
  | "reverse-revealing";

export function MobileAuthMascotTransition({
  phase,
  onCoverComplete,
  onRevealComplete,
}: {
  phase: MobileAuthMascotTransitionPhase;
  onCoverComplete: () => void;
  onRevealComplete: () => void;
}) {
  function handleFillAnimationEnd(event: AnimationEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget || event.animationName !== "mobile-auth-mascot-wipe-cover") return;

    if (phase === "covering") onCoverComplete();
    if (phase === "reverse-revealing") onRevealComplete();
  }

  function handleTransitionAnimationEnd(event: AnimationEvent<HTMLDivElement>) {
    if (
      event.target === event.currentTarget &&
      phase === "revealing" &&
      event.animationName === "mobile-auth-mascot-wipe-fade"
    ) {
      onRevealComplete();
    }
  }

  return (
    <div
      aria-hidden="true"
      className="mobile-auth-mascot-transition"
      data-auth-mascot-transition
      data-phase={phase}
      onAnimationEnd={handleTransitionAnimationEnd}
    >
      <div
        className="mobile-auth-mascot-transition__fill"
        data-auth-mascot-wipe-fill
        onAnimationEnd={handleFillAnimationEnd}
      />
      <div className="mobile-auth-mascot-transition__circle" />
      <div className="mobile-auth-mascot-transition__eyes">
        <Image
          alt=""
          aria-hidden="true"
          fill
          priority
          sizes="312px"
          src="/intro-eyes.png?v=2"
        />
      </div>
    </div>
  );
}
