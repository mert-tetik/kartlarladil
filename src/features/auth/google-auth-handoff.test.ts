import { describe, expect, it, vi } from "vitest";
import { navigateAfterNativeGoogleAuth } from "./google-auth-handoff";

describe("navigateAfterNativeGoogleAuth", () => {
  it("uses the local app navigator at the tutorial destination after Android Google auth", () => {
    const navigateWithinApp = vi.fn();
    const replaceRouter = vi.fn();

    const result = navigateAfterNativeGoogleAuth({
      currentHref: "https://www.foxiesdeck.com/_vite-poc/?nativeAuthCode=spent-code",
      nextPath: "/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=4",
      navigateWithinApp,
      replaceRouter,
    });

    expect(result).toBe("router");
    expect(navigateWithinApp).toHaveBeenCalledWith(
      "/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=4",
      { replace: true },
    );
    expect(replaceRouter).not.toHaveBeenCalled();
  });

  it("keeps nested routes in the local app and removes callback parameters", () => {
    const navigateWithinApp = vi.fn();

    navigateAfterNativeGoogleAuth({
      currentHref: "https://www.foxiesdeck.com/_vite-poc/native-launch?nativeAuthCode=spent-code",
      nextPath: "/my-cards?nativeAuthCode=stale&filter=learned#cards",
      navigateWithinApp,
      replaceRouter: vi.fn(),
    });

    expect(navigateWithinApp).toHaveBeenCalledWith("/my-cards?filter=learned#cards", { replace: true });
  });

  it("uses normal client routing outside the packaged Vite document", () => {
    const navigateWithinApp = vi.fn();
    const replaceRouter = vi.fn();

    const result = navigateAfterNativeGoogleAuth({
      currentHref: "https://www.foxiesdeck.com/login",
      nextPath: "/?mobileTutorial=1",
      navigateWithinApp,
      replaceRouter,
    });

    expect(result).toBe("router");
    expect(replaceRouter).toHaveBeenCalledWith("/?mobileTutorial=1");
    expect(navigateWithinApp).not.toHaveBeenCalled();
  });

  it("rejects an external destination rather than handing native auth off-origin", () => {
    expect(() => navigateAfterNativeGoogleAuth({
      currentHref: "https://www.foxiesdeck.com/_vite-poc/",
      nextPath: "https://attacker.invalid/",
      navigateWithinApp: vi.fn(),
      replaceRouter: vi.fn(),
    })).toThrow("Google auth must return to the current FoxiesDeck origin.");
  });
});
