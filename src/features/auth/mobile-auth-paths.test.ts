import { describe, expect, it } from "vitest";
import {
  createMobileTutorialPath,
  getMobileTutorialPreferences,
} from "@/features/auth/mobile-auth-paths";

describe("mobile tutorial auth paths", () => {
  it("builds a short tutorial return path with optional onboarding selections", () => {
    expect(createMobileTutorialPath()).toBe("/?mobileTutorial=1");
    expect(createMobileTutorialPath({
      preferredUiLocale: "tr",
      preferredLanguageCode: "en",
      profilePictureIndex: 4,
    })).toBe("/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=4");
  });

  it("accepts only supported, distinct language choices and valid avatar indexes", () => {
    expect(getMobileTutorialPreferences(
      "/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=4",
    )).toEqual({
      preferredUiLocale: "tr",
      preferredLanguageCode: "en",
      profilePictureIndex: 4,
    });
    expect(getMobileTutorialPreferences(
      "/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=tr&onboardingAvatar=4",
    )).toBeNull();
    expect(getMobileTutorialPreferences(
      "/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=99",
    )).toBeNull();
    expect(getMobileTutorialPreferences("//attacker.example/?mobileTutorial=1")).toBeNull();
  });
});
