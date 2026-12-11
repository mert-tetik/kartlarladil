import { getMobileClientHeaders } from "./mobile-client-version";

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
