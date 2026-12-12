"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { clearGoogleAuthPending, markGoogleAuthPending } from "@/features/auth/google-auth-flow";
import { getSafeNextPath } from "@/features/auth/auth-redirects";
import { navigateAfterNativeGoogleAuth } from "@/features/auth/google-auth-handoff";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useT } from "@/i18n/locale-provider";
import { hasLegacyNativeCapability, notifyNativeCapability } from "@/lib/native-capability-bridge";

export const NATIVE_GOOGLE_AUTH_CALLBACK_EVENT = "foxiesdeck:native-google-auth-callback";
export const NATIVE_GOOGLE_AUTH_CALLBACK_QUEUE_KEY = "__foxiesdeckNativeGoogleAuthQueue";

export interface NativeGoogleAuthCallbackPayload {
  code?: string;
  next?: string;
  error?: string;
  errorDescription?: string;
}

declare global {
  interface Window {
    __foxiesdeckNativeGoogleAuthQueue?: NativeGoogleAuthCallbackPayload[];
    FoxiesDeckNativeGoogleAuthCallback?: () => void;
  }
}

function getInitialCallbackPayload(): NativeGoogleAuthCallbackPayload | null {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("nativeAuthCode") ?? undefined;
  const error = params.get("nativeAuthError") ?? undefined;
  const next = params.get("nativeAuthNext") ?? undefined;
  const errorDescription = params.get("nativeAuthErrorDescription") ?? undefined;

  if (!code && !error) return null;
  return { code, next, error, errorDescription };
}

function replaceAppUrl(router: { replace: (href: string) => void }, destination: string) {
  const currentUrl = new URL(window.location.href);
  const targetUrl = new URL(destination, currentUrl.origin);
  const target = `${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`;

  if (targetUrl.origin === currentUrl.origin && targetUrl.pathname === currentUrl.pathname) {
    // App Router's native History API integration updates useSearchParams
    // without requesting the same server route again.
    window.history.replaceState(window.history.state, "", target);
    return;
  }

  router.replace(target);
}

function getCallbackKey(payload: NativeGoogleAuthCallbackPayload) {
  return [payload.code, payload.next, payload.error, payload.errorDescription].join("|");
}

function reportNativeAuthError(message: string): boolean {
  // The Vite shell has no legacy native-entry view to display this error.
  // Let its React auth gateway handle failures instead of treating the
  // generic async capability channel's successful post as UI confirmation.
  if (!hasLegacyNativeCapability("entry")) return false;
  return notifyNativeCapability("entry", "reportAuthError", message);
}

const replaceDocumentLocation = (href: string) => window.location.replace(href);

export function NativeGoogleAuthCallback({
  replaceDocument = replaceDocumentLocation,
}: {
  /** Injectable document navigation for deterministic router tests. */
  replaceDocument?: (href: string) => void;
} = {}) {
  const router = useRouter();
  const t = useT();
  const handledPayloadRef = useRef<string | null>(null);

  const processPayload = useCallback(async (payload: NativeGoogleAuthCallbackPayload) => {
    const code = payload.code?.trim();
    const callbackKey = getCallbackKey(payload);
    if ((!code && !payload.error) || handledPayloadRef.current === callbackKey) return;
    handledPayloadRef.current = callbackKey;

    markGoogleAuthPending();

    if (payload.error || !code) {
      clearGoogleAuthPending();
      if (reportNativeAuthError(t("auth.message.googleFailed"))) return;
      replaceAppUrl(
        router,
        `/?mobile-gateway-login=1&message=${encodeURIComponent(t("auth.message.googleFailed"))}`,
      );
      return;
    }

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);

      if (error) {
        throw error;
      }

      const nextPath = getSafeNextPath(payload.next, "/?mobileTutorial=1");
      // A document handoff on Android tears down every stale auth overlay and
      // portal. The local WebView client serves this Vite URL from the APK.
      navigateAfterNativeGoogleAuth({
        nextPath,
        currentHref: window.location.href,
        replaceDocument,
        replaceRouter: (href) => router.replace(href),
      });
    } catch {
      clearGoogleAuthPending();
      if (reportNativeAuthError(t("auth.message.googleFailed"))) return;
      replaceAppUrl(
        router,
        `/?mobile-gateway-login=1&message=${encodeURIComponent(t("auth.message.googleFailed"))}`,
      );
    }
  }, [replaceDocument, router, t]);

  useEffect(() => {
    const drainQueue = () => {
      const queued = window.__foxiesdeckNativeGoogleAuthQueue ?? [];
      window.__foxiesdeckNativeGoogleAuthQueue = [];
      queued.forEach((payload) => {
        void processPayload(payload);
      });
    };

    window.FoxiesDeckNativeGoogleAuthCallback = drainQueue;
    window.addEventListener(NATIVE_GOOGLE_AUTH_CALLBACK_EVENT, drainQueue);
    drainQueue();

    const initialPayload = getInitialCallbackPayload();
    if (initialPayload) {
      void processPayload(initialPayload);
    }

    return () => {
      window.removeEventListener(NATIVE_GOOGLE_AUTH_CALLBACK_EVENT, drainQueue);
      if (window.FoxiesDeckNativeGoogleAuthCallback === drainQueue) {
        delete window.FoxiesDeckNativeGoogleAuthCallback;
      }
    };
  }, [processPayload]);

  return null;
}
