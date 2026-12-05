import { useMemo, useSyncExternalStore } from "react";

const VITE_APP_BASE = "/_vite-poc";
const LOCAL_APP_ROUTES = new Set([
  "/",
  "/native-launch",
  "/login",
  "/register",
  "/register/preferences",
  "/reset-password",
  "/account/update-password",
  "/auth/callback",
  "/auth/recovery",
]);
const NAVIGATION_EVENT = "foxiesdeck:vite-poc-navigation";

function getLocationSnapshot() {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

function subscribeToLocation(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(NAVIGATION_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(NAVIGATION_EVENT, onChange);
  };
}

function getVirtualPathname(pathname: string) {
  if (pathname === VITE_APP_BASE || pathname === `${VITE_APP_BASE}/`) return "/";
  if (pathname.startsWith(`${VITE_APP_BASE}/`)) return pathname.slice(VITE_APP_BASE.length) || "/";
  return pathname;
}

function getLocalPath(pathname: string) {
  return pathname === "/" ? `${VITE_APP_BASE}/` : `${VITE_APP_BASE}${pathname}`;
}

function navigate(href: string, replace: boolean) {
  const destination = new URL(href, window.location.href);
  if (destination.origin !== window.location.origin) {
    window.location.assign(destination.href);
    return;
  }

  const virtualPath = getVirtualPathname(destination.pathname);
  if (LOCAL_APP_ROUTES.has(destination.pathname) || LOCAL_APP_ROUTES.has(virtualPath)) {
    destination.pathname = getLocalPath(virtualPath);
    const localHref = `${destination.pathname}${destination.search}${destination.hash}`;
    if (replace) window.history.replaceState(window.history.state, "", localHref);
    else window.history.pushState(window.history.state, "", localHref);
    window.dispatchEvent(new Event(NAVIGATION_EVENT));
    return;
  }

  window.location.assign(`${destination.pathname}${destination.search}${destination.hash}`);
}

export function usePathname() {
  const snapshot = useSyncExternalStore(subscribeToLocation, getLocationSnapshot, () => "/");
  const pathname = snapshot.split(/[?#]/, 1)[0] || "/";
  return getVirtualPathname(pathname);
}

export function useSearchParams() {
  const snapshot = useSyncExternalStore(subscribeToLocation, getLocationSnapshot, () => "/");
  const query = snapshot.includes("?") ? snapshot.slice(snapshot.indexOf("?") + 1).split("#", 1)[0] : "";
  return useMemo(() => new URLSearchParams(query), [query]);
}

export function useParams<RecordType extends Record<string, string | string[]>>(): RecordType {
  return {} as RecordType;
}

export function useSelectedLayoutSegment() {
  return null;
}

export function useSelectedLayoutSegments() {
  return [] as string[];
}

export function useRouter() {
  return useMemo(() => ({
    push: (href: string) => navigate(href, false),
    replace: (href: string) => navigate(href, true),
    back: () => window.history.back(),
    forward: () => window.history.forward(),
    refresh: () => window.dispatchEvent(new Event(NAVIGATION_EVENT)),
    prefetch: () => undefined,
  }), []);
}

export function redirect(href: string): never {
  navigate(href, true);
  throw new Error("VitePocNavigationRedirect");
}

export function notFound(): never {
  throw new Error("VitePocRouteNotFound");
}
