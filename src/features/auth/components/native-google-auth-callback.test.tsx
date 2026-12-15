import { act, render, waitFor } from "@testing-library/react";
import { createBrowserClient } from "@supabase/ssr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeGoogleAuthCallback } from "@/features/auth/components/native-google-auth-callback";

const mocks = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  createSupabaseClient: vi.fn(),
  replace: vi.fn(),
  authSession: null as null | { user: { id: string } | null; isSessionReady: boolean },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock("@/i18n/locale-provider", () => ({
  useT: () => (key: string) => key,
}));

vi.mock("@/features/auth/auth-client", () => ({
  useOptionalAuthSession: () => mocks.authSession,
}));

vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => mocks.createSupabaseClient(),
}));

describe("NativeGoogleAuthCallback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authSession = null;
    mocks.createSupabaseClient.mockReturnValue({
      auth: { exchangeCodeForSession: mocks.exchangeCodeForSession },
    });
    window.sessionStorage.clear();
    window.history.replaceState({}, "", "/?nativeAuthCode=initial-callback-code&nativeAuthNext=%2F%3FshowOffer%3D1");
  });

  afterEach(() => {
    for (const cookie of document.cookie.split(";")) {
      const name = cookie.trim().split("=", 1)[0];
      if (name?.startsWith("foxiesdeck-oauth-pkce-test")) {
        document.cookie = `${name}=; Max-Age=0; Path=/`;
      }
    }
    delete window.FoxiesDeckNativeApp;
    Reflect.deleteProperty(window, "FoxiesDeckNativeEntry");
  });

  it("exchanges the callback code and updates the same route without a server navigation", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });

    render(<NativeGoogleAuthCallback />);

    await act(async () => {
      await Promise.resolve();
    });

    expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith("initial-callback-code");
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
        { code: "deep-link-code", next: "/?mobileTutorial=1" },
      ];
      window.FoxiesDeckNativeGoogleAuthCallback?.();
      await Promise.resolve();
    });

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/my-cards"));
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(window.__foxiesdeckNativeGoogleAuthQueue).toEqual([]);
  });

  it("exchanges a callback code only once across remounted callback components", async () => {
    window.history.replaceState(
      {},
      "",
      "/?nativeAuthCode=multi-mount-code&nativeAuthNext=%2F%3FmobileTutorial%3D1",
    );
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });

    render(
      <>
        <NativeGoogleAuthCallback />
        <NativeGoogleAuthCallback />
      </>,
    );

    await waitFor(() => expect(mocks.exchangeCodeForSession).toHaveBeenCalledTimes(1));
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe("?mobileTutorial=1");
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("explicitly exchanges a native HTTPS callback code and navigates to its tutorial destination", async () => {
    window.history.replaceState(
      {},
      "",
      "/_vite-poc/auth/callback?native=1&code=https-callback-code&next=%2F%3FmobileTutorial%3D1",
    );
    mocks.exchangeCodeForSession.mockResolvedValue({ error: null });

    render(<NativeGoogleAuthCallback />);

    await waitFor(() => expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith("https-callback-code"));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/?mobileTutorial=1"));
  });

  it("leaves the empty callback route when Supabase already restored the user by routing to next", async () => {
    window.history.replaceState(
      {},
      "",
      "/_vite-poc/auth/callback?native=1&next=%2F%3FmobileTutorial%3D1",
    );
    mocks.authSession = { user: { id: "signed-in" }, isSessionReady: true };

    render(<NativeGoogleAuthCallback />);

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/?mobileTutorial=1"));
  });

  it("shows the login gateway instead of leaving a signed-out user on an empty callback route", async () => {
    window.history.replaceState({}, "", "/_vite-poc/auth/callback?native=1&next=%2F");
    mocks.authSession = { user: null, isSessionReady: true };

    render(<NativeGoogleAuthCallback />);

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith(
      expect.stringContaining("mobile-gateway-login=1"),
    ));
  });

  it("exchanges a native deep-link code with the real Supabase PKCE client and its stored verifier", async () => {
    window.history.replaceState({}, "", "/");
    const userId = "a0fcd4bd-95d2-48dd-a729-4a2d4a0d8c88";
    const expiresIn = 3_600;
    const nowSeconds = Math.floor(Date.now() / 1_000);
    const accessToken = `eyJhbGciOiJub25lIn0.${btoa(JSON.stringify({
      sub: userId,
      aud: "authenticated",
      role: "authenticated",
      exp: nowSeconds + expiresIn,
    })).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")}.synthetic-signature`;
    const user = {
      id: userId,
      aud: "authenticated",
      role: "authenticated",
      email: "vite-oauth-qa@example.invalid",
      email_confirmed_at: new Date().toISOString(),
      phone: "",
      app_metadata: { provider: "google", providers: ["google"] },
      user_metadata: { full_name: "Vite OAuth QA" },
      identities: [{ identity_id: userId, provider: "google", user_id: userId }],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const tokenRequests: Array<{ url: string; method: string | undefined; body: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      tokenRequests.push({
        url,
        method: init?.method,
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
      });
      return new Response(JSON.stringify({
        access_token: accessToken,
        token_type: "bearer",
        expires_in: expiresIn,
        expires_at: nowSeconds + expiresIn,
        refresh_token: "synthetic-refresh-token",
        user,
      }), { status: 200, headers: { "content-type": "application/json" } });
    });
    const supabase = createBrowserClient("https://supabase.example.invalid", "sb_publishable_test_only", {
      isSingleton: false,
      cookieOptions: { name: "foxiesdeck-oauth-pkce-test", path: "/", sameSite: "lax" },
      auth: { autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: fetchMock },
    });

    const oauthStart = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: "https://www.foxiesdeck.com/auth/callback?native=1",
        skipBrowserRedirect: true,
      },
    });
    expect(oauthStart.error).toBeNull();
    expect(oauthStart.data.url).toContain("code_challenge_method=s256");
    expect(document.cookie.split(";").some((cookie) => (
      cookie.trim().split("=", 1)[0]?.endsWith("-code-verifier")
    ))).toBe(true);

    mocks.createSupabaseClient.mockReturnValue(supabase);
    window.__foxiesdeckNativeGoogleAuthQueue = [{ code: "synthetic-native-code", next: "/my-cards" }];
    render(<NativeGoogleAuthCallback />);

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/my-cards"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(tokenRequests).toHaveLength(1);
    const tokenRequest = tokenRequests[0]!;
    expect(tokenRequest.url).toContain("/auth/v1/token?grant_type=pkce");
    expect(tokenRequest.method).toBe("POST");
    expect(tokenRequest.body.auth_code).toBe("synthetic-native-code");
    expect(typeof tokenRequest.body.code_verifier).toBe("string");
    expect((tokenRequest.body.code_verifier as string).length).toBeGreaterThanOrEqual(43);
    const cookieNames = document.cookie.split(";").map((cookie) => cookie.trim().split("=", 1)[0] ?? "");
    expect(cookieNames.some((name) => name.startsWith("foxiesdeck-oauth-pkce-test")
      && !name.endsWith("-code-verifier"))).toBe(true);
    expect(cookieNames.some((name) => name.endsWith("-code-verifier"))).toBe(false);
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
