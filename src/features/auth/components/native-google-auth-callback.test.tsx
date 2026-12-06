import { act, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
});
