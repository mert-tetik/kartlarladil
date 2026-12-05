export interface NativeApiResult<T = Record<string, unknown>> {
  response: Response;
  data: T;
}

export async function requestNativeApi<T = Record<string, unknown>>(
  path: string,
  init?: RequestInit,
): Promise<NativeApiResult<T>> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      Accept: "application/json",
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

export function navigateWithinPoc(path: string) {
  const destination = new URL(path, window.location.origin);
  const virtualPath = destination.pathname === "/native-launch" ? "/" : destination.pathname;
  const localPath = virtualPath === "/"
    ? "/_vite-poc/"
    : `/_vite-poc${virtualPath}`;
  const href = `${localPath}${destination.search}${destination.hash}`;
  window.history.pushState(window.history.state, "", href);
  window.dispatchEvent(new Event("foxiesdeck:vite-poc-navigation"));
}
