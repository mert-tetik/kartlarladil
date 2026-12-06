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
    const alreadyVersioned = url.pathname === "/api/mobile/v1" || url.pathname.startsWith("/api/mobile/v1/");
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/") || alreadyVersioned) {
      return originalFetch(input, init);
    }

    if (url.pathname === "/api/native-auth") {
      url.pathname = "/api/mobile/v1/auth";
    } else if (url.pathname.startsWith("/api/native-entry/")) {
      const endpoint = url.pathname.replace("/api/native-entry/", "");
      url.pathname = `/api/mobile/v1/${endpoint === "leaderboard" ? "native/leaderboard" : endpoint}`;
    } else {
      url.pathname = `/api/mobile/v1/${url.pathname.replace(/^\/api\//, "")}`;
    }

    if (inputRequest) {
      const request = init ? new Request(input, init) : input;
      return originalFetch(new Request(url, request));
    }
    return originalFetch(url.href, init);
  };

  markedWindow[INSTALL_MARKER] = true;
}
