import type { CardDesignTestSample } from "@/features/cards/card-design-test-sample";
import type { LocaleCode, Tier } from "@/types/domain";

type IntroTier = Extract<Tier, "A1" | "A2" | "B1">;

interface IntroCardDefinition {
  term: string;
  partOfSpeech: string;
  pronunciation: string;
  example: string;
  translations: Partial<Record<LocaleCode, string>>;
}

const ENGLISH_CARDS: Record<IntroTier, IntroCardDefinition> = {
  A1: {
    term: "house",
    partOfSpeech: "noun",
    pronunciation: "house",
    example: "Their house is near the park.",
    translations: {
      tr: "ev", en: "house", de: "Haus", ru: "дом", fr: "maison", es: "casa", it: "casa",
      pt: "casa", nl: "huis", pl: "dom", ar: "منزل", ja: "家", ko: "집", "zh-CN": "房子",
    },
  },
  A2: {
    term: "choose",
    partOfSpeech: "verb",
    pronunciation: "choose",
    example: "You can choose any seat.",
    translations: {
      tr: "seçmek", en: "choose", de: "wählen", ru: "выбирать", fr: "choisir", es: "elegir", it: "scegliere",
      pt: "escolher", nl: "kiezen", pl: "wybierać", ar: "يختار", ja: "選ぶ", ko: "고르다", "zh-CN": "选择",
    },
  },
  B1: {
    term: "achieve",
    partOfSpeech: "verb",
    pronunciation: "achieve",
    example: "She worked hard to achieve her goals.",
    translations: {
      tr: "başarmak", en: "achieve", de: "erreichen", ru: "достигать", fr: "atteindre", es: "lograr", it: "raggiungere",
      pt: "alcançar", nl: "bereiken", pl: "osiągnąć", ar: "يحقق", ja: "達成する", ko: "달성하다", "zh-CN": "实现",
    },
  },
};

const TURKISH_CARDS: Record<IntroTier, IntroCardDefinition> = {
  A1: {
    term: "ev",
    partOfSpeech: "isim",
    pronunciation: "ev",
    example: "Bu ev, parkın hemen yanında.",
    translations: { en: "house" },
  },
  A2: {
    term: "seçmek",
    partOfSpeech: "fiil",
    pronunciation: "seç-mek",
    example: "İstediğin kitabı seçebilirsin.",
    translations: { en: "choose" },
  },
  B1: {
    term: "başarmak",
    partOfSpeech: "fiil",
    pronunciation: "ba-şar-mak",
    example: "Uzun süre çalıştı ve sonunda başardı.",
    translations: { en: "achieve" },
  },
};

export const MOBILE_INTRO_CARD_TIERS = ["A1", "A2", "B1"] as const satisfies readonly IntroTier[];

export function getMobileIntroCardSample(nativeLanguage: LocaleCode, tier: IntroTier): CardDesignTestSample {
  const learningLanguage = nativeLanguage === "en" ? "tr" : "en";
  const definition = (learningLanguage === "tr" ? TURKISH_CARDS : ENGLISH_CARDS)[tier];
  const translation = definition.translations[nativeLanguage] ?? definition.translations.en;

  return {
    cardId: `mobile-intro-${learningLanguage}-${tier.toLowerCase()}`,
    learningLanguage,
    nativeLanguage,
    tier,
    term: definition.term,
    translation: translation ?? definition.term,
    partOfSpeech: definition.partOfSpeech,
    pronunciation: definition.pronunciation,
    example: definition.example,
  };
}
