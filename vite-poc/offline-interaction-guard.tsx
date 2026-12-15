import { useEffect, useRef, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "react-router";
import { useAppMessage } from "@/components/app-message-provider";
import { isTutorialVisibleState, useTutorialStore } from "@/features/tutorial/tutorial-store";
import { useT } from "@/i18n/locale-provider";
import { hasNativeCapability, requestNativeCapability } from "@/lib/native-capability-bridge";
import { isViteNetworkOnline, setViteNetworkOnline, subscribeViteNetworkStatus } from "@/lib/vite-offline-runtime";

const REACHABILITY_TIMEOUT_MS = 2_500;
const NATIVE_NETWORK_CHECK_TIMEOUT_MS = 750;
const NETWORK_CHECK_INTERVAL_MS = 1_000;
const OFFLINE_CONFIRMATION_FAILURES = 2;
const INTERACTIVE_SELECTOR = "button, a[href], [role=button], [role=link], input[type=submit], input[type=button]";
const isDocumentHidden = () => document.visibilityState === "hidden";
const AUTH_FLOW_PATHS = new Set([
  "/login",
  "/register",
  "/register/preferences",
  "/reset-password",
  "/account/update-password",
  "/auth/callback",
  "/auth/recovery",
]);

function isLandingPath(pathname: string) {
  return pathname === "/" || pathname === "/native-launch";
}

type OfflineMessageKind = "auth" | "translation" | "subscription" | "feature";

export function OfflineInteractionGuard() {
  const { showMessage } = useAppMessage();
  const t = useT();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isTutorialVisible = useTutorialStore(isTutorialVisibleState);
  const tutorialFlowActive = isTutorialVisible && (isLandingPath(pathname) || pathname.startsWith("/register"));
  const networkOnline = useSyncExternalStore(
    subscribeViteNetworkStatus,
    isViteNetworkOnline,
    () => true,
  );
  const previousOnlineRef = useRef<boolean | null>(null);
  const pendingOfflineNoticeRef = useRef(false);

  useEffect(() => {
    const wasOnline = previousOnlineRef.current;
    previousOnlineRef.current = networkOnline;

    if (networkOnline) {
      pendingOfflineNoticeRef.current = false;
      return;
    }

    if (wasOnline === false) {
      if (pendingOfflineNoticeRef.current && isLandingPath(pathname)) {
        pendingOfflineNoticeRef.current = false;
        showMessage(t("offline.connectionLost"), "error");
      }
      return;
    }

    if (isLandingPath(pathname) || AUTH_FLOW_PATHS.has(pathname) || isTutorialVisible) {
      showMessage(t("offline.connectionLost"), "error");
      return;
    }

    pendingOfflineNoticeRef.current = true;
    navigate("/", { replace: true });
  }, [isTutorialVisible, navigate, networkOnline, pathname, showMessage, t]);

  useEffect(() => {
    let disposed = false;
    let probing = false;
    let probeAgain = false;
    let initialCheck = true;
    let networkGeneration = 0;
    let consecutiveOfflineFailures = 0;
    let nativeNetworkCapabilityUnavailable = false;
    let timer: number | null = null;
    let timeout: number | null = null;
    let controller: AbortController | null = null;

    const fetchReachability = async (signal: AbortSignal) => {
      try {
        const response = await fetch(`/api/offline/reachability?viteOfflineProbe=${Date.now()}`, {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
          signal,
        });
        const payload = await response.json().catch(() => null) as { reachable?: unknown } | null;
        return response.ok && payload?.reachable === true;
      } catch {
        return false;
      }
    };

    const checkConnectivity = async () => {
      if (disposed || isDocumentHidden()) return;
      if (probing) {
        probeAgain = true;
        return;
      }

      probing = true;
      const generation = networkGeneration;
      try {
        let nativeOnline: boolean | null = null;
        if (!nativeNetworkCapabilityUnavailable && hasNativeCapability("network")) {
          let nativeTimeout: number | null = null;
          try {
            const timeoutMarker = Symbol("native-network-check-timeout");
            const result = await Promise.race([
              requestNativeCapability<unknown>("network", "hasValidatedInternet"),
              new Promise<typeof timeoutMarker>((resolve) => {
                nativeTimeout = window.setTimeout(() => resolve(timeoutMarker), NATIVE_NETWORK_CHECK_TIMEOUT_MS);
              }),
            ]);
            if (typeof result === "boolean") nativeOnline = result;
            else nativeNetworkCapabilityUnavailable = true;
          } catch {
            // Older shells may not expose this capability, and a stalled
            // bridge must not delay this one-second check; use browser + HTTP.
            nativeNetworkCapabilityUnavailable = true;
          } finally {
            if (nativeTimeout !== null) window.clearTimeout(nativeTimeout);
          }
        }

        if (disposed || generation !== networkGeneration) return;
        if (nativeOnline === true) {
          consecutiveOfflineFailures = 0;
          setViteNetworkOnline(true);
          return;
        }

        const mustVerifyAppReachability = initialCheck || nativeOnline === false || !navigator.onLine;
        if (!mustVerifyAppReachability) {
          consecutiveOfflineFailures = 0;
          setViteNetworkOnline(true);
          return;
        }

        // A successful app-origin request proves connectivity even if Android
        // or WebView reports navigator.onLine / validated-network incorrectly.
        const requestController = new AbortController();
        controller = requestController;
        const requestTimeout = window.setTimeout(() => requestController.abort(), REACHABILITY_TIMEOUT_MS);
        timeout = requestTimeout;
        const reachable = await fetchReachability(requestController.signal);
        window.clearTimeout(requestTimeout);
        if (timeout === requestTimeout) timeout = null;
        if (controller === requestController) controller = null;
        if (disposed || generation !== networkGeneration) return;
        if (reachable) {
          consecutiveOfflineFailures = 0;
          setViteNetworkOnline(true);
          return;
        }

        const browserReportsOffline = !navigator.onLine;
        const nativeConfirmsOffline = nativeOnline === false;
        if (nativeConfirmsOffline || browserReportsOffline) {
          consecutiveOfflineFailures += 1;
          if (consecutiveOfflineFailures >= OFFLINE_CONFIRMATION_FAILURES) {
            setViteNetworkOnline(false);
          }
        } else {
          // A failed app endpoint alone may be a server/API issue, not an
          // internet outage. Do not block an online user on that evidence.
          consecutiveOfflineFailures = 0;
          setViteNetworkOnline(true);
        }
      } finally {
        if (timeout !== null) window.clearTimeout(timeout);
        timeout = null;
        controller?.abort();
        controller = null;
        probing = false;
        initialCheck = false;
        if (probeAgain && !disposed && !isDocumentHidden()) {
          probeAgain = false;
          initialCheck = true;
          void checkConnectivity();
        }
      }
    };

    const handleOffline = () => {
      // Browser events can be stale/incorrect in WebView. Verify them instead
      // of immediately blocking every interaction.
      networkGeneration += 1;
      initialCheck = true;
      void checkConnectivity();
    };
    const handleOnline = () => {
      networkGeneration += 1;
      initialCheck = true;
      consecutiveOfflineFailures = 0;
      void checkConnectivity();
    };
    const handleVisible = () => {
      if (document.visibilityState === "visible") {
        networkGeneration += 1;
        initialCheck = true;
        void checkConnectivity();
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    window.addEventListener("focus", handleVisible);
    document.addEventListener("visibilitychange", handleVisible);
    void checkConnectivity();
    timer = window.setInterval(() => {
      // Poll native validated connectivity (or the browser signal) every
      // second. HTTP is only needed while the signal is offline/uncertain.
      void checkConnectivity();
    }, NETWORK_CHECK_INTERVAL_MS);

    return () => {
      disposed = true;
      controller?.abort();
      if (timeout !== null) window.clearTimeout(timeout);
      if (timer !== null) window.clearInterval(timer);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("focus", handleVisible);
      document.removeEventListener("visibilitychange", handleVisible);
    };
  }, []);

  useEffect(() => {
    const getMessage = (kind: OfflineMessageKind | undefined) => {
      switch (kind) {
        case "auth": return t("offline.authRequired");
        case "translation": return t("offline.translationRequired");
        case "subscription": return t("offline.subscriptionRequired");
        default: return t("offline.featureUnavailable");
      }
    };

    const blockClick = (event: Event) => {
      if (isViteNetworkOnline() || tutorialFlowActive) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const control = target.closest(INTERACTIVE_SELECTOR);
      if (!control) return;

      const messageScope = control.closest<HTMLElement>("[data-vite-offline-message]");
      const messageKind = messageScope?.dataset.viteOfflineMessage as OfflineMessageKind | undefined;
      const isMessageControl = messageScope === control || (
        messageScope instanceof HTMLFormElement &&
        control.closest("form") === messageScope &&
        control.matches('button[type="submit"], input[type="submit"]')
      );
      if (messageScope && isMessageControl) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        showMessage(getMessage(messageKind), "error");
        return;
      }

      const allowed = control.closest(
        '[data-vite-offline-allow="true"], [data-vite-offline-allow-descendants="true"], [data-vite-offline-review="true"], [data-mobile-back-close], [data-tutorial-layer="custom-card"], [data-tutorial-layer="card-groups"]',
      );
      if (allowed) return;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      showMessage(t("offline.featureUnavailable"), "error");
    };

    const blockSubmit = (event: Event) => {
      if (isViteNetworkOnline() || tutorialFlowActive) return;
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (form.dataset.viteOfflineAllowSubmit === "true") return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const kind = form.closest<HTMLElement>("[data-vite-offline-message]")?.dataset.viteOfflineMessage as OfflineMessageKind | undefined;
      showMessage(kind === "auth" ? t("offline.authRequired") : t("offline.featureUnavailable"), "error");
    };

    document.addEventListener("click", blockClick, true);
    document.addEventListener("submit", blockSubmit, true);
    return () => {
      document.removeEventListener("click", blockClick, true);
      document.removeEventListener("submit", blockSubmit, true);
    };
  }, [showMessage, t, tutorialFlowActive]);

  return null;
}
