import { afterEach, describe, expect, it, vi } from "vitest";
import { getVitePocReloadUrl, navigateWithinPoc, registerLocalNavigator, requestNativeApi } from "./http";

describe("requestNativeApi", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses the versioned mobile contract for native auth and entry requests", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await requestNativeApi("/api/native-entry/bootstrap?refresh=1");
    expect(fetchMock).toHaveBeenCalledWith("/api/mobile/v1/bootstrap?refresh=1", expect.objectContaining({
      credentials: "same-origin",
      cache: "no-store",
      headers: expect.objectContaining({
        Accept: "application/json",
        "X-FoxiesDeck-Client": "android-vite",
        "X-FoxiesDeck-API-Version": "1",
      }),
    }));

    fetchMock.mockClear();
    await requestNativeApi("/api/native-auth", { method: "POST", body: "{}" });
    expect(fetchMock).toHaveBeenCalledWith("/api/mobile/v1/auth", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ "Content-Type": "application/json" }),
    }));
  });

  it("rejects cross-origin API URLs before sending credentials", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestNativeApi("https://attacker.example/api/native-entry/bootstrap"))
      .rejects.toThrow("Mobile API requests must remain same-origin.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("navigateWithinPoc", () => {
  afterEach(() => {
    registerLocalNavigator(null);
    window.history.replaceState({}, "", "/");
  });

  it("routes app paths through the local router without changing origin", () => {
    const navigate = vi.fn();
    registerLocalNavigator(navigate);

    navigateWithinPoc("/_vite-poc/card-draw?language=tr#cards");

    expect(navigate).toHaveBeenCalledWith("/card-draw?language=tr#cards", undefined);
    expect(window.location.pathname).toBe("/");
  });

  it("maps the legacy native-launch path to the local app root", () => {
    const navigate = vi.fn();
    registerLocalNavigator(navigate);

    navigateWithinPoc("/native-launch", { replace: true });

    expect(navigate).toHaveBeenCalledWith("/", { replace: true });
  });

  it("rejects cross-origin navigation instead of falling back to remote UI", () => {
    const navigate = vi.fn();
    registerLocalNavigator(navigate);

    expect(() => navigateWithinPoc("https://www.foxiesdeck.com/card-draw")).toThrow(
      "Local app navigation cannot leave the current origin.",
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe("/");
  });

  it("fails closed if navigation is requested before the router is registered", () => {
    expect(() => navigateWithinPoc("/card-draw")).toThrow("Local app router is not ready to navigate.");
  });
});

describe("getVitePocReloadUrl", () => {
  it("reloads the local Vite route and preserves native shell markers", () => {
    const destination = new URL(getVitePocReloadUrl(
      "/?mobileTutorial=1&onboardingLanguage=es",
      "https://www.foxiesdeck.com/_vite-poc/?twa=1&native=1",
    ));

    expect(destination.origin).toBe("https://www.foxiesdeck.com");
    expect(destination.pathname).toBe("/_vite-poc/");
    expect(destination.searchParams.get("mobileTutorial")).toBe("1");
    expect(destination.searchParams.get("onboardingLanguage")).toBe("es");
    expect(destination.searchParams.get("native")).toBe("1");
    expect(destination.searchParams.get("twa")).toBe("1");
  });

  it("maps the legacy native-launch destination to the local Vite root", () => {
    const destination = new URL(getVitePocReloadUrl(
      "/native-launch?mobileTutorial=1",
      "https://www.foxiesdeck.com/_vite-poc/login?native=1",
    ));

    expect(destination.pathname).toBe("/_vite-poc/");
    expect(destination.searchParams.get("mobileTutorial")).toBe("1");
    expect(destination.searchParams.get("native")).toBe("1");
  });

  it("fails closed for cross-origin reload destinations", () => {
    expect(() => getVitePocReloadUrl("https://attacker.example/", "https://www.foxiesdeck.com/_vite-poc/"))
      .toThrow("Local app navigation cannot leave the current origin.");
  });
});
