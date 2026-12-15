import { getMobileClientHeaders } from "./mobile-client-version";
import { VITE_POC_ROUTER_BASENAME } from "../next-compat/router-path";

export interface NativeApiResult<T = Record<string, unknown>> {
  response: Response;
  data: T;
}

type LocalNavigate = (path: string, options?: { replace?: boolean }) => void;

let localNavigate: LocalNavigate | null = null;

export function registerLocalNavigator(navigate: LocalNavigate | null) {
  localNavigate = navigate;
}

export async function requestNativeApi<T = Record<string, unknown>>(
  path: string,
  init?: RequestInit,
): Promise<NativeApiResult<T>> {
  const requestUrl = new URL(path, window.location.origin);
  if (requestUrl.origin !== window.location.origin) {
    throw new Error("Mobile API requests must remain same-origin.");
  }

  if (requestUrl.pathname === "/api/native-auth") {
    requestUrl.pathname = "/api/mobile/v1/auth";
  } else if (requestUrl.pathname.startsWith("/api/native-entry/")) {
    const endpoint = requestUrl.pathname.replace("/api/native-entry/", "");
    requestUrl.pathname = `/api/mobile/v1/${endpoint === "leaderboard" ? "native/leaderboard" : endpoint}`;
  }

  const response = await fetch(`${requestUrl.pathname}${requestUrl.search}`, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      ...getMobileClientHeaders(),
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  const data = await response.json().catch(() => ({})) as T;
  return { response, data };
}

export async function getNativeBootstrap() {
  return requestNativeApi<Record<string, unknown>>("/api/native-entry/bootstrap");
}

export function navigateWithinPoc(path: string, options?: { replace?: boolean }) {
  const destination = new URL(path, window.location.origin);
  if (destination.origin !== window.location.origin) {
    throw new Error("Local app navigation cannot leave the current origin.");
  }

  const pathname = destination.pathname.replace(/^\/_vite-poc(?=\/|$)/, "") || "/";
  const virtualPath = pathname === "/native-launch" ? "/" : pathname;
  if (!localNavigate) {
    throw new Error("Local app router is not ready to navigate.");
  }

  localNavigate(`${virtualPath}${destination.search}${destination.hash}`, options);
}

export function getVitePocReloadUrl(path: string, currentHref = window.location.href): string {
  const current = new URL(currentHref);
  const destination = new URL(path, current.origin);
  if (destination.origin !== current.origin) {
    throw new Error("Local app navigation cannot leave the current origin.");
  }

  let virtualPath = destination.pathname.replace(/^\/_vite-poc(?=\/|$)/, "") || "/";
  if (virtualPath === "/native-launch") virtualPath = "/";

  const target = new URL(current.origin);
  target.pathname = virtualPath === "/"
    ? `${VITE_POC_ROUTER_BASENAME}/`
    : `${VITE_POC_ROUTER_BASENAME}${virtualPath}`;
  target.search = destination.search;
  target.hash = destination.hash;

  // Keep the native-shell markers needed by mobile behavior across the full
  // document reload that restores a server-issued Supabase cookie session.
  for (const key of ["native", "twa"]) {
    if (!target.searchParams.has(key) && current.searchParams.has(key)) {
      target.searchParams.set(key, current.searchParams.get(key) ?? "1");
    }
  }

  return target.toString();
}

export function reloadWithinPoc(path: string) {
  window.location.replace(getVitePocReloadUrl(path));
}
