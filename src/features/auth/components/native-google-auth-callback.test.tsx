import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeGoogleAuthCallback } from "@/features/auth/components/native-google-auth-callback";

const mocks = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/i18n/locale-provider", () => ({
  useT: () => (key: string) => key,
}));

vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: { exchangeCodeForSession: mocks.exchangeCodeForSession },
  }),
}));

describe("NativeGoogleAuthCallback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/?nativeAuthCode=oauth-code&nativeAuthNext=%2F%3FshowOffer%3D1");
  });

  afterEach(() => {
    delete window.FoxiesDeckNativeApp;
    Reflect.deleteProperty(window, "FoxiesDeckNativeEntry");
  });

  it("exchanges the callback code and updates the same route without a server navigation", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });

    render(<NativeGoogleAuthCallback />);

    await act(async () => {
      await Promise.resolve();
    });

    expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith("oauth-code");
    expect(window.location.search).toBe("?showOffer=1");
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("consumes and deduplicates callbacks queued by the Android activity", async () => {
    window.history.replaceState({}, "", "/");
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
    render(<NativeGoogleAuthCallback />);

    await act(async () => {
      window.__foxiesdeckNativeGoogleAuthQueue = [
        { code: "deep-link-code", next: "/my-cards" },
        { code: "deep-link-code", next: "/my-cards" },
      ];
      window.FoxiesDeckNativeGoogleAuthCallback?.();
      await Promise.resolve();
    });

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/my-cards"));
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(window.__foxiesdeckNativeGoogleAuthQueue).toEqual([]);
  });

  it("returns to the login gateway when the native PKCE exchange fails", async () => {
    window.history.replaceState({}, "", "/");
    mocks.exchangeCodeForSession.mockResolvedValue({ error: new Error("invalid authorization code") });
    render(<NativeGoogleAuthCallback />);

    await act(async () => {
      window.__foxiesdeckNativeGoogleAuthQueue = [{ code: "expired-code", next: "/" }];
      window.FoxiesDeckNativeGoogleAuthCallback?.();
      await Promise.resolve();
    });

    await waitFor(() => expect(window.location.search).toContain("mobile-gateway-login=1"));
    expect(window.location.search).not.toContain("expired-code");
  });

  it("keeps OAuth errors in the React gateway when the Vite async bridge has no native entry view", async () => {
    const channel = {
      postMessage: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      onmessage: null,
    };
    window.FoxiesDeckNativeApp = channel;
    window.history.replaceState({}, "", "/?nativeAuthError=access_denied");

    render(<NativeGoogleAuthCallback />);

    await waitFor(() => expect(window.location.search).toContain("mobile-gateway-login=1"));
    expect(channel.postMessage).not.toHaveBeenCalled();
    expect(window.location.search).toContain("auth.message.googleFailed");
  });

  it("continues reporting OAuth errors to the legacy native entry view", async () => {
    const reportAuthError = vi.fn(() => true);
    Object.defineProperty(window, "FoxiesDeckNativeEntry", {
      configurable: true,
      value: { reportAuthError },
    });
    window.history.replaceState({}, "", "/?nativeAuthError=access_denied");

    render(<NativeGoogleAuthCallback />);

    await waitFor(() => expect(reportAuthError).toHaveBeenCalledWith("auth.message.googleFailed"));
    expect(window.location.search).toContain("nativeAuthError=access_denied");
    expect(window.location.search).not.toContain("mobile-gateway-login=1");
  });
});
