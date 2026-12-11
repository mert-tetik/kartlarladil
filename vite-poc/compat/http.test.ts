import { afterEach, describe, expect, it, vi } from "vitest";
import { navigateWithinPoc, registerLocalNavigator, requestNativeApi } from "./http";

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
