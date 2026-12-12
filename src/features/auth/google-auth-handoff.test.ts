import { describe, expect, it, vi } from "vitest";
import { navigateAfterNativeGoogleAuth } from "./google-auth-handoff";

describe("navigateAfterNativeGoogleAuth", () => {
  it("reloads the packaged Vite document at the tutorial destination after Android Google auth", () => {
    const replaceDocument = vi.fn();
    const replaceRouter = vi.fn();

    const result = navigateAfterNativeGoogleAuth({
      currentHref: "https://www.foxiesdeck.com/_vite-poc/?nativeAuthCode=spent-code",
      nextPath: "/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=4",
      replaceDocument,
      replaceRouter,
    });

    expect(result).toBe("document");
    expect(replaceDocument).toHaveBeenCalledWith(
      "https://www.foxiesdeck.com/_vite-poc/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=4",
    );
    expect(replaceRouter).not.toHaveBeenCalled();
  });

  it("keeps nested routes inside the local Vite bundle and removes callback parameters", () => {
    const replaceDocument = vi.fn();

    navigateAfterNativeGoogleAuth({
      currentHref: "https://www.foxiesdeck.com/_vite-poc/native-launch?nativeAuthCode=spent-code",
      nextPath: "/my-cards?nativeAuthCode=stale&filter=learned#cards",
      replaceDocument,
      replaceRouter: vi.fn(),
    });

    expect(replaceDocument).toHaveBeenCalledWith(
      "https://www.foxiesdeck.com/_vite-poc/my-cards?filter=learned#cards",
    );
  });

  it("uses normal client routing outside the packaged Vite document", () => {
    const replaceDocument = vi.fn();
    const replaceRouter = vi.fn();

    const result = navigateAfterNativeGoogleAuth({
      currentHref: "https://www.foxiesdeck.com/login",
      nextPath: "/?mobileTutorial=1",
      replaceDocument,
      replaceRouter,
    });

    expect(result).toBe("router");
    expect(replaceRouter).toHaveBeenCalledWith("/?mobileTutorial=1");
    expect(replaceDocument).not.toHaveBeenCalled();
  });

  it("rejects an external destination rather than handing native auth off-origin", () => {
    expect(() => navigateAfterNativeGoogleAuth({
      currentHref: "https://www.foxiesdeck.com/_vite-poc/",
      nextPath: "https://attacker.invalid/",
      replaceDocument: vi.fn(),
      replaceRouter: vi.fn(),
    })).toThrow("Google auth must return to the current FoxiesDeck origin.");
  });
});
