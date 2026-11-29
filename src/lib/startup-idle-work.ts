export const NATIVE_STARTUP_READY_EVENT = "foxiesdeck:native-startup-ready";

const NATIVE_STARTUP_READY_FLAG = "__foxiesdeckNativeStartupReady";
const DEFAULT_NATIVE_STARTUP_TIMEOUT_MS = 6_000;
const DEFAULT_IDLE_TIMEOUT_MS = 2_500;

type StartupWindow = Window & {
  [NATIVE_STARTUP_READY_FLAG]?: boolean;
  cancelIdleCallback?: (handle: number) => void;
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
};

function getStartupWindow() {
  return window as StartupWindow;
}

export function markNativeStartupReady() {
  if (typeof window === "undefined") return;

  const browserWindow = getStartupWindow();
  browserWindow[NATIVE_STARTUP_READY_FLAG] = true;
  browserWindow.dispatchEvent(new Event(NATIVE_STARTUP_READY_EVENT));
}

export function isNativeStartupReady() {
  if (typeof window === "undefined") return false;
  return Boolean(getStartupWindow()[NATIVE_STARTUP_READY_FLAG]);
}

/**
 * Schedules non-critical startup work after the first usable native launch
 * state and an idle period. The timeout is only a safety net: a missing
 * bridge signal must never leave background work permanently disabled.
 */
export function scheduleAfterStartupIdle(
  work: () => void | Promise<void>,
  options: {
    waitForNativeStartup?: boolean;
    nativeStartupTimeoutMs?: number;
    idleTimeoutMs?: number;
  } = {},
) {
  if (typeof window === "undefined") return () => undefined;

  const browserWindow = getStartupWindow();
  const waitForNativeStartup = options.waitForNativeStartup === true;
  const nativeStartupTimeoutMs = options.nativeStartupTimeoutMs ?? DEFAULT_NATIVE_STARTUP_TIMEOUT_MS;
  const idleTimeoutMs = options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
  let cancelled = false;
  let started = false;
  let nativeStartupTimer: number | null = null;
  let idleTimer: number | null = null;
  let idleCallbackId: number | null = null;

  const cleanupIdleSchedule = () => {
    if (idleTimer !== null) {
      window.clearTimeout(idleTimer);
      idleTimer = null;
    }
    if (idleCallbackId !== null) {
      browserWindow.cancelIdleCallback?.(idleCallbackId);
      idleCallbackId = null;
    }
  };

  const runWork = () => {
    if (cancelled || started) return;
    started = true;
    cleanupIdleSchedule();
    try {
      void Promise.resolve(work()).catch(() => undefined);
    } catch {
      // Non-critical startup work must never surface an application error.
    }
  };

  const scheduleIdleWork = () => {
    if (cancelled || started) return;

    if (browserWindow.requestIdleCallback) {
      idleCallbackId = browserWindow.requestIdleCallback(runWork, { timeout: idleTimeoutMs });
      return;
    }

    idleTimer = window.setTimeout(runWork, 0);
  };

  let removeNativeReadyListener = () => undefined;
  const waitForNativeReady = waitForNativeStartup && !isNativeStartupReady();

  if (waitForNativeReady) {
    const onNativeReady = () => {
      if (nativeStartupTimer !== null) {
        window.clearTimeout(nativeStartupTimer);
        nativeStartupTimer = null;
      }
      removeNativeReadyListener();
      scheduleIdleWork();
    };

    browserWindow.addEventListener(NATIVE_STARTUP_READY_EVENT, onNativeReady, { once: true });
    removeNativeReadyListener = () => {
      browserWindow.removeEventListener(NATIVE_STARTUP_READY_EVENT, onNativeReady);
    };
    nativeStartupTimer = window.setTimeout(onNativeReady, nativeStartupTimeoutMs);
  } else {
    scheduleIdleWork();
  }

  return () => {
    cancelled = true;
    if (nativeStartupTimer !== null) {
      window.clearTimeout(nativeStartupTimer);
      nativeStartupTimer = null;
    }
    removeNativeReadyListener();
    cleanupIdleSchedule();
  };
}
