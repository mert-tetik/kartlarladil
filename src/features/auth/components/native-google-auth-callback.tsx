"use client";

import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { clearGoogleAuthPending, markGoogleAuthPending } from "@/features/auth/google-auth-flow";
import { getSafeNextPath } from "@/features/auth/auth-redirects";
import { isNativeGoogleOAuthCallbackUrl } from "@/features/auth/google-oauth-redirects";
import { useOptionalAuthSession } from "@/features/auth/auth-client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useT } from "@/i18n/locale-provider";
import { hasLegacyNativeCapability, notifyNativeCapability } from "@/lib/native-capability-bridge";

export const NATIVE_GOOGLE_AUTH_CALLBACK_EVENT = "foxiesdeck:native-google-auth-callback";
export const NATIVE_GOOGLE_AUTH_CALLBACK_QUEUE_KEY = "__foxiesdeckNativeGoogleAuthQueue";
const MAX_HANDLED_NATIVE_GOOGLE_CODES = 8;
const handledNativeGoogleCodes = new Set<string>();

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
  const nativeHttpsCallback = isNativeGoogleOAuthCallbackUrl(new URL(window.location.href));
  const code = params.get("nativeAuthCode") ?? (nativeHttpsCallback ? params.get("code") : null) ?? undefined;
  const error = params.get("nativeAuthError") ?? (nativeHttpsCallback ? params.get("error") : null) ?? undefined;
  const next = params.get("nativeAuthNext") ?? (nativeHttpsCallback ? params.get("next") : null) ?? undefined;
  const errorDescription = params.get("nativeAuthErrorDescription") ??
    (nativeHttpsCallback ? params.get("error_description") : null) ?? undefined;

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

function claimNativeGoogleCode(code: string): boolean {
  if (handledNativeGoogleCodes.has(code)) return false;

  handledNativeGoogleCodes.add(code);
  if (handledNativeGoogleCodes.size > MAX_HANDLED_NATIVE_GOOGLE_CODES) {
    const oldestCode = handledNativeGoogleCodes.values().next().value;
    if (oldestCode) handledNativeGoogleCodes.delete(oldestCode);
  }

  return true;
}

function reportNativeAuthError(message: string): boolean {
  // The Vite shell has no legacy native-entry view to display this error.
  // Let its React auth gateway handle failures instead of treating the
  // generic async capability channel's successful post as UI confirmation.
  if (!hasLegacyNativeCapability("entry")) return false;
  return notifyNativeCapability("entry", "reportAuthError", message);
}

export function NativeGoogleAuthCallback() {
  const router = useRouter();
  const t = useT();
  const authSession = useOptionalAuthSession();
  const handledPayloadRef = useRef<string | null>(null);

  const processPayload = useCallback(async (payload: NativeGoogleAuthCallbackPayload) => {
    const code = payload.code?.trim();
    const callbackKey = getCallbackKey(payload);
    if ((!code && !payload.error) || handledPayloadRef.current === callbackKey) return;
    // The same one-time PKCE code can arrive through both the Android
    // onNewIntent bridge and an initial callback URL, and the callback
    // component may be remounted during auth state changes. Dedupe by code,
    // not by the accompanying `next` value, before starting any async work.
    if (code && !claimNativeGoogleCode(code)) return;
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

      const nextPath = getSafeNextPath(payload.next, "/");
      replaceAppUrl(router, nextPath);
      // AuthSessionProvider clears the pending marker after it has loaded the
      // profile. Keeping it until then prevents the login screen from flashing.
    } catch {
      clearGoogleAuthPending();
      if (reportNativeAuthError(t("auth.message.googleFailed"))) return;
      replaceAppUrl(
        router,
        `/?mobile-gateway-login=1&message=${encodeURIComponent(t("auth.message.googleFailed"))}`,
      );
    }
  }, [router, t]);

  useEffect(() => {
    const callbackUrl = new URL(window.location.href);
    if (!isNativeGoogleOAuthCallbackUrl(callbackUrl)) return;

    const params = callbackUrl.searchParams;
    const hasCallbackPayload = Boolean(
      params.get("code") ||
      params.get("error") ||
      params.get("nativeAuthCode") ||
      params.get("nativeAuthError"),
    );
    if (hasCallbackPayload || !authSession?.isSessionReady) return;

    if (authSession.user) {
      replaceAppUrl(router, getSafeNextPath(params.get("next"), "/?mobileTutorial=1"));
      return;
    }

    replaceAppUrl(
      router,
      `/?mobile-gateway-login=1&message=${encodeURIComponent(t("auth.message.googleFailed"))}`,
    );
  }, [authSession, router, t]);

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
