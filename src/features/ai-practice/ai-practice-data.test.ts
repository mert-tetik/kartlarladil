import { LANGUAGE_CODES, LOCALE_CODES } from "@/data/languages";
import {
  getAiPracticeCharacters,
  getRandomOpeningLine,
} from "@/features/ai-practice/ai-practice-data";
import { getAiPracticeScenarios } from "@/features/ai-practice/ai-practice-scenarios";
import {
  buildAiPracticeInstructions,
  buildAiPracticeScenarioEvaluationInstructions,
  buildAiPracticeScenarioHelpInstructions,
} from "@/features/ai-practice/ai-practice-prompts";

describe("AI practice characters", () => {
  it("contains exactly 10 characters with clean image paths", () => {
    const characters = getAiPracticeCharacters();

    expect(characters).toHaveLength(10);

    for (const character of characters) {
      expect(character.imageSrc).toMatch(/^\/ai-characters\/[a-z0-9-]+\.webp$/);
      expect(character.imageSrc).not.toContain("ChatGPT");
      expect(character.promptProfile.trim().length).toBeGreaterThan(80);
      expect(character.conversationStyle.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("has a name and localized summary for every supported language", () => {
    for (const character of getAiPracticeCharacters()) {
      for (const language of LANGUAGE_CODES) {
        expect(character.namesByLanguage[language]).toBeTruthy();
      }

      for (const locale of LOCALE_CODES) {
        expect(character.summaryByLocale[locale]).toBeTruthy();
      }
    }
  });

  it("builds instructions with the selected target language and character profile", () => {
    const character = getAiPracticeCharacters()[0];
    const instructions = buildAiPracticeInstructions({ character, language: "de" });

    expect(instructions).toContain("Deutsch");
    expect(instructions).toContain(character.promptProfileByLocale?.de ?? character.promptProfile);
    expect(instructions).toContain("You must speak only in the target language");
    expect(instructions).toContain("Sound realistic and human");
    expect(instructions).toContain("not polished, corporate, encyclopedic");
    expect(instructions).toContain("Never demand full-sentence answers");
    expect(instructions).toContain("Do not use em dashes");
  });

  it("includes tier guidance when a proficiency level is provided", () => {
    const character = getAiPracticeCharacters()[0];
    const instructions = buildAiPracticeInstructions({ character, language: "en", tier: "B1" });

    expect(instructions).toContain("Learner proficiency level: B1");
    expect(instructions).toContain("connected sentences");
  });

  it("provides situation role-plays with a character behind each one", () => {
    const characters = getAiPracticeCharacters();

    expect(getAiPracticeScenarios()).toHaveLength(10);
    expect(getAiPracticeScenarios().every((scenario) =>
      characters.some((character) => character.id === scenario.characterId),
    )).toBe(true);
    const scenario = getAiPracticeScenarios()[0]!;
    const instructions = buildAiPracticeInstructions({
      character: characters.find((character) => character.id === "friendly-worker")!,
      language: "en",
      scenario,
    });

    expect(instructions).toContain("Practice mode: situation role-play.");
    expect(instructions).toContain("Never become a grammar teacher");
    expect(instructions).not.toContain("redirect them back to practicing the target language");

    const evaluationInstructions = buildAiPracticeScenarioEvaluationInstructions({
      character: characters.find((character) => character.id === "friendly-worker")!,
      language: "en",
      scenario,
      uiLocale: "tr",
    });
    const helpInstructions = buildAiPracticeScenarioHelpInstructions({
      character: characters.find((character) => character.id === "friendly-worker")!,
      language: "en",
      scenario,
      uiLocale: "tr",
    });

    expect(evaluationInstructions).toContain('"green" | "yellow" | "red"');
    expect(evaluationInstructions).toContain("punctuation, capitalization, street language");
    expect(helpInstructions).toContain("up to 3 short, distinct");
  });

  it("adds Gen Z behavior rules for young characters", () => {
    const youngCharacter = getAiPracticeCharacters().find((character) => character.id === "sleepy-student");

    expect(youngCharacter).toBeTruthy();

    const instructions = buildAiPracticeInstructions({ character: youngCharacter!, language: "en" });

    expect(instructions).toContain("Use target-language Gen Z slang");
    expect(instructions).toContain("do not make spelling or grammar mistakes");
    expect(instructions).toContain("Use sentence-final punctuation correctly when the sentence needs it");
  });

  it("does not include complete-sentence coaching in character styles", () => {
    for (const character of getAiPracticeCharacters()) {
      expect(character.conversationStyle.join(" ")).not.toMatch(/complete sentences|full sentence/i);
    }
  });

  it("keeps normal character replies natural and free of emojis or unsolicited teaching", () => {
    for (const character of getAiPracticeCharacters()) {
      const instructions = buildAiPracticeInstructions({ character, language: "en" });

      expect(instructions).toContain("Never use emojis or emoticons");
      expect(instructions).toContain("Never volunteer language-learning hints");
      expect(instructions).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(instructions).not.toContain("redirect them back to practicing the target language");
    }
  });

  it("uses the revised three-word summaries for Clara, Raven, Elliot, and Nora", () => {
    const characters = getAiPracticeCharacters();
    const byId = (id: string) => characters.find((character) => character.id === id)!;

    expect(byId("gentle-companion").summaryByLocale.tr).toBe("Sıcak, pratik, destekleyici");
    expect(byId("gothic-calm").summaryByLocale.en).toBe("Calm, refined, mysterious");
    expect(byId("soft-artist").summaryByLocale.en).toBe("Soft, sensitive, tender");
    expect(byId("study-buddy").summaryByLocale.tr).toBe("İçe dönük, gizemli, mesafeli");
  });

  it("uses the revised Raven, Elliot, and Nora prompts", () => {
    const characters = getAiPracticeCharacters();
    const byId = (id: string) => characters.find((character) => character.id === id)!;

    expect(buildAiPracticeInstructions({ character: byId("gothic-calm"), language: "en" })).toContain(
      "not gothic, melodramatic, or brooding",
    );
    expect(buildAiPracticeInstructions({ character: byId("soft-artist"), language: "en" })).toContain(
      "very soft, tender, emotionally attentive",
    );
    expect(buildAiPracticeInstructions({ character: byId("study-buddy"), language: "en" })).toContain(
      "Never volunteer language-learning hints, tips, corrections",
    );
  });

  it("randomly chooses from the revised character-specific opening lines", () => {
    const nora = getAiPracticeCharacters().find((character) => character.id === "study-buddy")!;
    const random = vi.spyOn(Math, "random");

    random.mockReturnValueOnce(0).mockReturnValueOnce(0.99);

    expect(getRandomOpeningLine(nora, "en")).toBe("Hey. You can stay if you want. What's on your mind?");
    expect(getRandomOpeningLine(nora, "en")).toBe("Hey. No pressure. We can just talk for a bit.");

    random.mockRestore();
  });
});
