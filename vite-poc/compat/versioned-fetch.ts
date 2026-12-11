import { getMobileClientHeaders } from "./mobile-client-version";
import { reportClientUpdateRequired } from "./client-update-required";

const INSTALL_MARKER = "__foxiesDeckAndroidViteFetchV1Installed" as const;

type MarkedWindow = Window & { [INSTALL_MARKER]?: boolean };

export function installVersionedMobileFetch() {
  if (typeof window === "undefined") return;
  const markedWindow = window as MarkedWindow;
  if (markedWindow[INSTALL_MARKER]) return;

  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const inputRequest = input instanceof Request;
    let url: URL;
    try {
      url = new URL(inputRequest ? input.url : input instanceof URL ? input.href : input, window.location.href);
    } catch {
      return originalFetch(input, init);
    }
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/")) {
      return originalFetch(input, init);
    }

    const alreadyVersioned = url.pathname === "/api/mobile/v1" || url.pathname.startsWith("/api/mobile/v1/");
    if (!alreadyVersioned) {
      if (url.pathname === "/api/native-auth") {
        url.pathname = "/api/mobile/v1/auth";
      } else if (url.pathname.startsWith("/api/native-entry/")) {
        const endpoint = url.pathname.replace("/api/native-entry/", "");
        url.pathname = `/api/mobile/v1/${endpoint === "leaderboard" ? "native/leaderboard" : endpoint}`;
      } else {
        url.pathname = `/api/mobile/v1/${url.pathname.replace(/^\/api\//, "")}`;
      }
    }

    if (inputRequest) {
      const request = init ? new Request(input, init) : input;
      const routedRequest = new Request(url.href, request);
      const headers = new Headers(routedRequest.headers);
      for (const [name, value] of Object.entries(getMobileClientHeaders())) headers.set(name, value);
      return observeMobileUpdateRequirement(originalFetch(new Request(routedRequest, { headers })));
    }

    const headers = new Headers(init?.headers);
    for (const [name, value] of Object.entries(getMobileClientHeaders())) headers.set(name, value);
    return observeMobileUpdateRequirement(originalFetch(alreadyVersioned ? input : url.href, { ...init, headers }));
  };

  markedWindow[INSTALL_MARKER] = true;
}

function observeMobileUpdateRequirement(responsePromise: Promise<Response>): Promise<Response> {
  return responsePromise.then((response) => {
    if (response.status !== 426) return response;

    void response.clone().json().then((payload: unknown) => {
      if (!payload || typeof payload !== "object") return;
      const data = payload as Record<string, unknown>;
      if (data.errorCode !== "client_update_required") return;
      if (typeof data.currentVersionCode !== "number" || typeof data.minimumVersionCode !== "number") return;
      reportClientUpdateRequired({
        currentVersionCode: data.currentVersionCode,
        minimumVersionCode: data.minimumVersionCode,
      });
    }).catch(() => undefined);

    return response;
  });
}
