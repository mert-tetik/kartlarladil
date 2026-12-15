import { describe, expect, it } from "vitest";
import {
  getGoogleOAuthRedirectTo,
  getNativeGoogleAuthHandoffUrl,
  isNativeGoogleOAuthCallbackUrl,
  isPkceCodeVerifierError,
} from "@/features/auth/google-oauth-redirects";

describe("Google OAuth redirects", () => {
  it("uses the allow-listed HTTPS callback before handing native OAuth back to the WebView", () => {
    const redirectTo = new URL(getGoogleOAuthRedirectTo(
      "https://www.foxiesdeck.com",
      "/?mobileLanguageRefresh=1&showOffer=1",
      true,
    ));

    expect(redirectTo.protocol).toBe("https:");
    expect(redirectTo.host).toBe("www.foxiesdeck.com");
    expect(redirectTo.pathname).toBe("/auth/callback");
    expect(redirectTo.searchParams.get("native")).toBe("1");
    expect(redirectTo.searchParams.get("next")).toBe("/?mobileLanguageRefresh=1&showOffer=1");
  });

  it("keeps ordinary web OAuth redirects on HTTPS without a native marker", () => {
    const redirectTo = new URL(getGoogleOAuthRedirectTo(
      "https://www.foxiesdeck.com",
      "/card-draw",
      false,
    ));

    expect(redirectTo.protocol).toBe("https:");
    expect(redirectTo.searchParams.get("native")).toBeNull();
  });

  it("hands the authorization code back to the native app callback", () => {
    const handoff = new URL(getNativeGoogleAuthHandoffUrl("oauth-code", "/?showOffer=1"));

    expect(handoff.protocol).toBe("foxiesdeck:");
    expect(handoff.host).toBe("auth");
    expect(handoff.pathname).toBe("/callback");
    expect(handoff.searchParams.get("code")).toBe("oauth-code");
    expect(handoff.searchParams.get("next")).toBe("/?showOffer=1");
  });

  it("recognizes only the native HTTPS callback routes that must be exchanged by the app", () => {
    expect(isNativeGoogleOAuthCallbackUrl(new URL(
      "https://www.foxiesdeck.com/_vite-poc/auth/callback?native=1&code=opaque",
    ))).toBe(true);
    expect(isNativeGoogleOAuthCallbackUrl(new URL(
      "https://www.foxiesdeck.com/auth/callback?code=opaque",
    ))).toBe(false);
    expect(isNativeGoogleOAuthCallbackUrl(new URL(
      "https://www.foxiesdeck.com/_vite-poc/auth/callback?native=0&code=opaque",
    ))).toBe(false);
  });

  it("recognizes PKCE verifier errors without treating unrelated auth errors as handoff candidates", () => {
    expect(isPkceCodeVerifierError({ code: "pkce_code_verifier_not_found" })).toBe(true);
    expect(isPkceCodeVerifierError({ message: "PKCE code verifier is missing" })).toBe(true);
    expect(isPkceCodeVerifierError({ code: "invalid_grant", message: "OAuth failed" })).toBe(false);
  });
});
