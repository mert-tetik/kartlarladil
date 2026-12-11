import { afterEach, describe, expect, it, vi } from "vitest";
import { installVersionedMobileFetch } from "./versioned-fetch";
import { getClientUpdateRequirement } from "./client-update-required";

describe("versioned mobile fetch bridge", () => {
  const originalFetch = window.fetch;
  afterEach(() => {
    window.fetch = originalFetch;
    delete (window as Window & { __foxiesDeckAndroidViteFetchV1Installed?: boolean })
      .__foxiesDeckAndroidViteFetchV1Installed;
    vi.unstubAllGlobals();
  });

  it("routes same-origin shared UI API calls through the versioned contract", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      void init;
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    window.fetch = fetchMock;
    installVersionedMobileFetch();

    await window.fetch("/api/ask/chat", { method: "POST", body: "{}" });

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(new URL("/api/mobile/v1/ask/chat", window.location.href).href);
    expect((init as RequestInit).method).toBe("POST");
    expect(new Headers((init as RequestInit).headers).get("X-FoxiesDeck-Client")).toBe("android-vite");
    expect(new Headers((init as RequestInit).headers).get("X-FoxiesDeck-API-Version")).toBe("1");
  });

  it("leaves external calls and already-versioned calls unchanged", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      void init;
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    window.fetch = fetchMock;
    installVersionedMobileFetch();

    await window.fetch("https://api.example.com/data");
    await window.fetch("/api/mobile/v1/bootstrap");

    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://api.example.com/data");
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/mobile/v1/bootstrap");
    expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get("X-FoxiesDeck-Client")).toBe("android-vite");
  });

  it("reports an explicit server-enforced update requirement without consuming the response body", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      void init;
      return new Response(JSON.stringify({
        status: "error",
        errorCode: "client_update_required",
        currentVersionCode: 204,
        minimumVersionCode: 205,
      }), { status: 426, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    window.fetch = fetchMock;
    installVersionedMobileFetch();

    const response = await window.fetch("/api/mobile/v1/bootstrap");
    await vi.waitFor(() => expect(getClientUpdateRequirement()).toEqual({
      currentVersionCode: 204,
      minimumVersionCode: 205,
    }));

    expect(response.status).toBe(426);
    await expect(response.json()).resolves.toMatchObject({ errorCode: "client_update_required" });
  });
});
