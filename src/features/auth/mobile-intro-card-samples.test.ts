import { describe, expect, it } from "vitest";
import { getMobileIntroCardSample, MOBILE_INTRO_CARD_TIERS } from "@/features/auth/mobile-intro-card-samples";

describe("mobile intro card samples", () => {
  it("uses Turkish as the learning language for an English-native user", () => {
    const sample = getMobileIntroCardSample("en", "A1");

    expect(sample).toMatchObject({
      learningLanguage: "tr",
      nativeLanguage: "en",
      term: "ev",
      translation: "house",
    });
  });

  it("uses English as the learning language and the detected locale for translation", () => {
    const sample = getMobileIntroCardSample("de", "A1");

    expect(sample).toMatchObject({
      learningLanguage: "en",
      nativeLanguage: "de",
      term: "house",
      translation: "Haus",
    });
  });

  it("shows A1, A2, and B1 samples without a C1 sample", () => {
    expect(MOBILE_INTRO_CARD_TIERS).toEqual(["A1", "A2", "B1"]);
    expect(getMobileIntroCardSample("tr", "B1").tier).toBe("B1");
  });
});
