"use client";

import { useEffect } from "react";
import { preloadWebpFrameSequence } from "@/components/webp-frame-sequence-player";
import { preloadQuizCriticalMedia } from "@/features/quiz/quiz-video-preload";
import { getTwaMode } from "@/features/install-app/twa-mode";
import { scheduleAfterStartupIdle } from "@/lib/startup-idle-work";

export function AppCriticalMediaPreloader() {
  useEffect(() => {
    let disposed = false;
    let quizPreloadTimer: number | null = null;
    let startupFailsafe: number | null = null;

    const startQuizPreload = () => {
      if (disposed || quizPreloadTimer !== null) return;
      quizPreloadTimer = window.setTimeout(() => {
        if (!disposed) preloadQuizCriticalMedia();
      }, 0);
    };

    const cancelStartupWork = scheduleAfterStartupIdle(() => {
      startupFailsafe = window.setTimeout(startQuizPreload, 2500);
      void preloadWebpFrameSequence("tutorial-welcome", 16).finally(() => {
        if (startupFailsafe !== null) {
          window.clearTimeout(startupFailsafe);
          startupFailsafe = null;
        }
        startQuizPreload();
      });
    }, { waitForNativeStartup: getTwaMode() });

    return () => {
      disposed = true;
      cancelStartupWork();
      if (startupFailsafe !== null) window.clearTimeout(startupFailsafe);
      if (quizPreloadTimer !== null) window.clearTimeout(quizPreloadTimer);
    };
  }, []);

  return null;
}
