import { z } from "zod";
import { VOCABULARY_CARDS } from "@/data/cards";
import {
  CARD_GROUPS,
  CARD_GROUP_IMAGE_PATHS,
  getCardGroupForCard,
  getCardsForGroup,
  type CardGroupIcon,
} from "@/features/cards/card-groups";
import { getPrimaryCardTranslation, getStudyLocale } from "@/features/cards/card-localization";
import type { LanguageCode, LocaleCode, Tier, VocabularyCard } from "@/types/domain";
export { BONUS_QUESTION_POINTS, getBonusQuestionPoints } from "@/features/quiz/bonus-question-constants";
export type { BonusQuestionKind } from "@/features/quiz/bonus-question-constants";

const IMPOSTER_OUTSIDER_WORD_COUNT = 5;
const IMPOSTER_VERB_GROUPS: readonly CardGroupIcon[] = ["commonVerbs", "advancedVerbs"];

export interface BonusPair {
  id: string;
  cardId: string;
  term: string;
  meaning: string;
}

export interface MatchingBonusQuestion {
  kind: "matching";
  pairs: BonusPair[];
  terms: BonusPair[];
  meanings: BonusPair[];
}

export interface SentenceOrderToken {
  id: string;
  text: string;
}

export interface SentenceOrderBonusQuestion {
  kind: "sentence-order";
  sentence: string;
  nativeSentence?: string;
  tokens: SentenceOrderToken[];
  acceptedTokenOrders: string[][];
  sourceCardId: string;
}

export interface CategoryWord {
  id: string;
  cardId: string;
  text: string;
}

export interface BonusCategory {
  id: string;
  name: string;
  nameKey?: CardGroupIcon;
  wordIds: string[];
}

export interface CategorySortBonusQuestion {
  kind: "category-sort";
  categories: BonusCategory[];
  words: CategoryWord[];
}

export interface ImposterOption {
  id: string;
  cardId: string;
  text: string;
  isImposter: boolean;
}

export interface ImposterBonusQuestion {
  kind: "imposter";
  groupId: CardGroupIcon;
  groupImageSrc: string;
  options: ImposterOption[];
  correctOptionId: string;
}

export type BonusQuestion =
  | MatchingBonusQuestion
  | SentenceOrderBonusQuestion
  | CategorySortBonusQuestion
  | ImposterBonusQuestion;

export const generatedSentenceBonusSchema = z.object({
  sentence: z.string().trim().min(2).max(180),
  nativeSentence: z.string().trim().min(2).max(240),
  tokens: z.array(z.string().trim().min(1).max(40)).min(2).max(14),
  alternativeTokenOrders: z.array(
    z.array(z.string().trim().min(1).max(40)).min(2).max(14),
  ).max(4).default([]),
  sourceCardId: z.string().trim().min(1).max(160),
});

export const generatedCategoryBonusSchema = z.object({
  categories: z.array(
    z.object({
      name: z.string().trim().min(1).max(60),
      cardIds: z.array(z.string().trim().min(1).max(160)).length(3),
    }),
  ).length(2),
});

export type GeneratedSentenceBonus = z.infer<typeof generatedSentenceBonusSchema>;
export type GeneratedCategoryBonus = z.infer<typeof generatedCategoryBonusSchema>;

export const BONUS_COPY: Record<LocaleCode, {
  intro: string;
  matchingTitle: string;
  matchingPrompt: string;
  sentenceTitle: string;
  sentencePrompt: string;
  categoryTitle: string;
  categoryPrompt: string;
  imposterTitle: string;
  imposterPrompt: string;
  check: string;
  correct: string;
  incorrect: string;
  bonusPoints: string;
}> = {
  tr: { intro: "BONUS SORU", matchingTitle: "Eşleştir", matchingPrompt: "Eşleştir", sentenceTitle: "Cümleyi kur", sentencePrompt: "Cümleyi kur", categoryTitle: "Kategorilere ayır", categoryPrompt: "Kelimeleri doğru gruba yerleştir", imposterTitle: "Alakalı olanı bul", imposterPrompt: "Alakalı olanı bul", check: "Kontrol et", correct: "Doğru bildin!", incorrect: "Bu kez olmadı.", bonusPoints: "Bonus puan" },
  en: { intro: "BONUS QUESTION", matchingTitle: "Match them", matchingPrompt: "Match", sentenceTitle: "Build the sentence", sentencePrompt: "Build the sentence", categoryTitle: "Sort the categories", categoryPrompt: "Place each word in the right group", imposterTitle: "Find the related one", imposterPrompt: "Find the related one", check: "Check", correct: "You got it!", incorrect: "Not this time.", bonusPoints: "Bonus points" },
  de: { intro: "BONUSFRAGE", matchingTitle: "Ordne zu", matchingPrompt: "Zuordnen", sentenceTitle: "Bilde den Satz", sentencePrompt: "Satz bilden", categoryTitle: "Sortiere die Kategorien", categoryPrompt: "Ordne jedes Wort der richtigen Gruppe zu", imposterTitle: "Finde das passende Wort", imposterPrompt: "Finde das passende Wort", check: "Prüfen", correct: "Richtig!", incorrect: "Diesmal nicht.", bonusPoints: "Bonuspunkte" },
  ru: { intro: "БОНУСНЫЙ ВОПРОС", matchingTitle: "Сопоставь", matchingPrompt: "Сопоставь", sentenceTitle: "Составь предложение", sentencePrompt: "Составь предложение", categoryTitle: "Распредели по категориям", categoryPrompt: "Помести каждое слово в нужную группу", imposterTitle: "Найди подходящее слово", imposterPrompt: "Найди подходящее слово", check: "Проверить", correct: "Правильно!", incorrect: "Не в этот раз.", bonusPoints: "Бонусные очки" },
  fr: { intro: "QUESTION BONUS", matchingTitle: "Associe-les", matchingPrompt: "Associe", sentenceTitle: "Construis la phrase", sentencePrompt: "Construis la phrase", categoryTitle: "Trie les catégories", categoryPrompt: "Place chaque mot dans le bon groupe", imposterTitle: "Trouve le mot associé", imposterPrompt: "Trouve le mot associé", check: "Vérifier", correct: "Bonne réponse !", incorrect: "Pas cette fois.", bonusPoints: "Points bonus" },
  es: { intro: "PREGUNTA EXTRA", matchingTitle: "Relaciona", matchingPrompt: "Relaciona", sentenceTitle: "Forma la frase", sentencePrompt: "Forma la frase", categoryTitle: "Ordena las categorías", categoryPrompt: "Coloca cada palabra en el grupo correcto", imposterTitle: "Encuentra la palabra relacionada", imposterPrompt: "Encuentra la palabra relacionada", check: "Comprobar", correct: "¡Correcto!", incorrect: "Esta vez no.", bonusPoints: "Puntos extra" },
  it: { intro: "DOMANDA BONUS", matchingTitle: "Abbina", matchingPrompt: "Abbina", sentenceTitle: "Costruisci la frase", sentencePrompt: "Costruisci la frase", categoryTitle: "Dividi per categorie", categoryPrompt: "Metti ogni parola nel gruppo corretto", imposterTitle: "Trova la parola collegata", imposterPrompt: "Trova la parola collegata", check: "Controlla", correct: "Risposta corretta!", incorrect: "Non questa volta.", bonusPoints: "Punti bonus" },
  pt: { intro: "PERGUNTA BÔNUS", matchingTitle: "Combine", matchingPrompt: "Combine", sentenceTitle: "Monte a frase", sentencePrompt: "Monte a frase", categoryTitle: "Separe as categorias", categoryPrompt: "Coloque cada palavra no grupo certo", imposterTitle: "Encontre a palavra relacionada", imposterPrompt: "Encontre a palavra relacionada", check: "Conferir", correct: "Você acertou!", incorrect: "Desta vez não.", bonusPoints: "Pontos bônus" },
  nl: { intro: "BONUSVRAAG", matchingTitle: "Koppel ze", matchingPrompt: "Koppel", sentenceTitle: "Bouw de zin", sentencePrompt: "Bouw de zin", categoryTitle: "Sorteer de categorieën", categoryPrompt: "Plaats elk woord in de juiste groep", imposterTitle: "Vind het bijbehorende woord", imposterPrompt: "Vind het bijbehorende woord", check: "Controleren", correct: "Goed gedaan!", incorrect: "Deze keer niet.", bonusPoints: "Bonuspunten" },
  pl: { intro: "PYTANIE BONUSOWE", matchingTitle: "Dopasuj", matchingPrompt: "Dopasuj", sentenceTitle: "Ułóż zdanie", sentencePrompt: "Ułóż zdanie", categoryTitle: "Sortuj kategorie", categoryPrompt: "Umieść każde słowo w odpowiedniej grupie", imposterTitle: "Znajdź powiązane słowo", imposterPrompt: "Znajdź powiązane słowo", check: "Sprawdź", correct: "Dobrze!", incorrect: "Tym razem nie.", bonusPoints: "Punkty bonusowe" },
  ar: { intro: "سؤال إضافي", matchingTitle: "طابقها", matchingPrompt: "طابق", sentenceTitle: "كوّن الجملة", sentencePrompt: "كوّن الجملة", categoryTitle: "رتب الفئات", categoryPrompt: "ضع كل كلمة في المجموعة الصحيحة", imposterTitle: "اعثر على الكلمة المرتبطة", imposterPrompt: "اعثر على الكلمة المرتبطة", check: "تحقق", correct: "إجابة صحيحة!", incorrect: "ليس هذه المرة.", bonusPoints: "نقاط إضافية" },
  ja: { intro: "ボーナス問題", matchingTitle: "組み合わせ", matchingPrompt: "組み合わせよう", sentenceTitle: "文を作る", sentencePrompt: "文を作ろう", categoryTitle: "カテゴリー分け", categoryPrompt: "単語を正しいグループに入れてください", imposterTitle: "関連する言葉を探す", imposterPrompt: "関連する言葉を探そう", check: "確認", correct: "正解です！", incorrect: "今回は違います。", bonusPoints: "ボーナスポイント" },
  ko: { intro: "보너스 문제", matchingTitle: "짝 맞추기", matchingPrompt: "짝을 맞추세요", sentenceTitle: "문장 만들기", sentencePrompt: "문장을 만들어 보세요", categoryTitle: "범주별로 나누기", categoryPrompt: "각 단어를 알맞은 그룹에 넣으세요", imposterTitle: "관련된 단어 찾기", imposterPrompt: "관련된 단어를 찾으세요", check: "확인", correct: "정답이에요!", incorrect: "이번에는 아니에요.", bonusPoints: "보너스 포인트" },
  "zh-CN": { intro: "奖励题", matchingTitle: "配对", matchingPrompt: "配对", sentenceTitle: "组成句子", sentencePrompt: "组成句子", categoryTitle: "分类", categoryPrompt: "将每个单词放入正确的类别", imposterTitle: "找出相关的词", imposterPrompt: "找出相关的词", check: "检查", correct: "答对了！", incorrect: "这次不对。", bonusPoints: "奖励积分" },
};

export function getBonusCopy(locale: LocaleCode) {
  return BONUS_COPY[locale] ?? BONUS_COPY.en;
}

export const MATCHING_BONUS_TITLES: Record<LocaleCode, string> = {
  tr: "Kelimeleri anlamlarıyla eşleştir",
  en: "Match each word to its meaning",
  de: "Ordne jedes Wort seiner Bedeutung zu",
  ru: "Сопоставь каждое слово с его значением",
  fr: "Associe chaque mot à sa signification",
  es: "Relaciona cada palabra con su significado",
  it: "Abbina ogni parola al suo significato",
  pt: "Associe cada palavra ao seu significado",
  nl: "Koppel elk woord aan de betekenis",
  pl: "Dopasuj każde słowo do jego znaczenia",
  ar: "طابق كل كلمة مع معناها",
  ja: "単語を正しい意味と組み合わせよう",
  ko: "각 단어를 알맞은 뜻과 짝지으세요",
  "zh-CN": "将每个单词与正确含义配对",
};

export const MATCHING_COLUMN_COPY: Record<LocaleCode, { terms: string; meanings: string }> = {
  tr: { terms: "Kelimeler", meanings: "Anlamlar" },
  en: { terms: "Words", meanings: "Meanings" },
  de: { terms: "Wörter", meanings: "Bedeutungen" },
  ru: { terms: "Слова", meanings: "Значения" },
  fr: { terms: "Mots", meanings: "Significations" },
  es: { terms: "Palabras", meanings: "Significados" },
  it: { terms: "Parole", meanings: "Significati" },
  pt: { terms: "Palavras", meanings: "Significados" },
  nl: { terms: "Woorden", meanings: "Betekenissen" },
  pl: { terms: "Słowa", meanings: "Znaczenia" },
  ar: { terms: "كلمات", meanings: "معانٍ" },
  ja: { terms: "単語", meanings: "意味" },
  ko: { terms: "단어", meanings: "뜻" },
  "zh-CN": { terms: "单词", meanings: "含义" },
};

export function getMatchingColumnCopy(locale: LocaleCode) {
  return MATCHING_COLUMN_COPY[locale] ?? MATCHING_COLUMN_COPY.en;
}

export function getMatchingLearnedSelectionProbability(learnedCount: number) {
  const normalizedCount = Math.max(0, Math.floor(learnedCount));

  if (normalizedCount <= 10) return 0.2;
  if (normalizedCount <= 20) return 0.4;
  if (normalizedCount <= 30) return 0.6;
  if (normalizedCount < 40) return 0.75;
  return 0.9;
}

const MATCHING_TIER_ORDER: readonly Tier[] = ["A1", "A2", "B1", "B2", "C1"];

export type MatchingTierWeights = Record<Tier, number>;

/**
 * Keep the matching question close to the learner's actual vocabulary level.
 * A tier's weight is its number of learned cards, so every slot can make an
 * independent tier choice while the learner's learned-tier distribution stays
 * represented in the question.
 */
export function getMatchingLearnedTierWeights(
  learnedCards: VocabularyCard[],
): MatchingTierWeights {
  const weights: MatchingTierWeights = {
    A1: 0,
    A2: 0,
    B1: 0,
    B2: 0,
    C1: 0,
  };
  const seenCardIds = new Set<string>();

  for (const card of learnedCards) {
    if (seenCardIds.has(card.id)) continue;
    seenCardIds.add(card.id);
    weights[card.tier] += 1;
  }

  return weights;
}

function selectMatchingCardByTier(
  cards: VocabularyCard[],
  tierWeights: MatchingTierWeights,
): VocabularyCard | null {
  const cardsByTier = new Map<Tier, VocabularyCard[]>();

  for (const card of cards) {
    const tierCards = cardsByTier.get(card.tier) ?? [];
    tierCards.push(card);
    cardsByTier.set(card.tier, tierCards);
  }

  const availableTiers = MATCHING_TIER_ORDER.flatMap((tier) => {
    const tierCards = cardsByTier.get(tier);
    return tierCards?.length ? [{ tier, cards: tierCards }] : [];
  });
  if (availableTiers.length === 0) return null;

  const learnedTiers = availableTiers.filter(({ tier }) => tierWeights[tier] > 0);
  const weightedTiers = learnedTiers.length > 0 ? learnedTiers : availableTiers;
  const totalWeight = weightedTiers.reduce(
    (total, { tier }) => total + Math.max(0, tierWeights[tier]),
    0,
  );

  let selectedTier = weightedTiers[0];
  if (totalWeight > 0) {
    let cursor = Math.random() * totalWeight;
    for (const tierPool of weightedTiers) {
      cursor -= tierWeights[tierPool.tier];
      if (cursor < 0) {
        selectedTier = tierPool;
        break;
      }
    }
  } else {
    selectedTier = weightedTiers[Math.floor(Math.random() * weightedTiers.length)];
  }

  if (!selectedTier) return null;
  return selectedTier.cards[Math.floor(Math.random() * selectedTier.cards.length)] ?? null;
}

export function buildMatchingBonusQuestion(
  cards: VocabularyCard[],
  uiLocale: LocaleCode,
  seed: string,
  learnedCards: VocabularyCard[] = [],
): MatchingBonusQuestion | null {
  const learnedCardIds = new Set(learnedCards.map((card) => card.id));
  const candidates = shuffle([...cards]).filter((card, index, all) => {
    const meaning = getPrimaryCardTranslation(card, uiLocale).trim();
    return Boolean(meaning) && all.findIndex((other) => other.id === card.id) === index;
  });

  const learnedSelectionProbability = getMatchingLearnedSelectionProbability(learnedCards.length);
  const learnedTierWeights = getMatchingLearnedTierWeights(learnedCards);
  const selectedCards: VocabularyCard[] = [];
  const usedTermKeys = new Set<string>();
  const usedMeaningKeys = new Set<string>();

  for (let index = 0; index < 4; index += 1) {
    const availableCandidates = candidates.filter((card) => {
      const termKey = normalizeMatchingValue(card.term);
      const meaningKey = normalizeMatchingValue(getPrimaryCardTranslation(card, uiLocale));
      return !usedTermKeys.has(termKey) && !usedMeaningKeys.has(meaningKey);
    });
    const learnedCandidates = availableCandidates.filter((card) => learnedCardIds.has(card.id));
    const randomCandidates = availableCandidates.filter((card) => !learnedCardIds.has(card.id));
    const preferLearned = Math.random() < learnedSelectionProbability;
    const preferredPool = preferLearned ? learnedCandidates : randomCandidates;
    const fallbackPool = preferLearned ? randomCandidates : learnedCandidates;
    const pool = preferredPool.length > 0 ? preferredPool : fallbackPool;

    if (pool.length === 0) return null;

    const selectedCard = selectMatchingCardByTier(pool, learnedTierWeights);
    if (!selectedCard) return null;

    selectedCards.push(selectedCard);
    usedTermKeys.add(normalizeMatchingValue(selectedCard.term));
    usedMeaningKeys.add(normalizeMatchingValue(getPrimaryCardTranslation(selectedCard, uiLocale)));
  }

  const pairs = selectedCards.map((card, index) => ({
    id: `${seed}-pair-${index}`,
    cardId: card.id,
    term: card.term,
    meaning: getPrimaryCardTranslation(card, uiLocale),
  }));

  return {
    kind: "matching",
    pairs,
    terms: shuffle(pairs),
    meanings: shuffle(pairs),
  };
}

function normalizeMatchingValue(value: string) {
  return value.trim().normalize("NFKC").toLocaleLowerCase();
}

export function buildFallbackSentenceOrderQuestion(
  cards: VocabularyCard[],
  seed: string,
  uiLocale: LocaleCode = "en",
  catalogCards: readonly VocabularyCard[] = VOCABULARY_CARDS,
): SentenceOrderBonusQuestion | null {
  const candidates = shuffle(cards).flatMap((card) =>
    card.examples
      .map((example) => ({ card, example, sentence: example.sentence.trim() }))
      .filter(({ sentence }) => sentence.split(/\s+/u).length >= 2),
  );
  const candidate = candidates[0];

  if (!candidate) return null;

  const tokens = candidate.sentence.split(/\s+/u).map((text, index) => ({
    id: `${seed}-token-${index}`,
    text,
  }));

  return {
    kind: "sentence-order",
    sentence: candidate.sentence,
    nativeSentence: getFallbackNativeExampleSentence(candidate.card, candidate.example.id, uiLocale, catalogCards),
    tokens,
    acceptedTokenOrders: [tokens.map((token) => token.id)],
    sourceCardId: candidate.card.id,
  };
}

function getFallbackNativeExampleSentence(
  sourceCard: VocabularyCard,
  exampleId: string,
  uiLocale: LocaleCode,
  catalogCards: readonly VocabularyCard[],
) {
  const directTranslation = sourceCard.examples
    .find((example) => example.id === exampleId)
    ?.translation
    .trim();
  if (directTranslation) return directTranslation;

  const nativeLanguage = sourceCard.language === uiLocale
    ? getStudyLocale(sourceCard.language, uiLocale)
    : uiLocale;
  const nativeCard = catalogCards.find((card) =>
    card.language === nativeLanguage &&
    card.englishKey === sourceCard.englishKey &&
    card.tier === sourceCard.tier &&
    card.termKind === sourceCard.termKind &&
    card.partOfSpeech === sourceCard.partOfSpeech,
  );
  const matchingExample = nativeCard?.examples.find((example) => example.id === exampleId)
    ?? nativeCard?.examples[0];

  return matchingExample?.sentence.trim() || undefined;
}

export function buildFallbackCategoryBonusQuestion(
  language: LanguageCode,
  seed: string,
  preferredCards: VocabularyCard[] = [],
  catalogCards: readonly VocabularyCard[] = VOCABULARY_CARDS,
): CategorySortBonusQuestion | null {
  const usedCardIds = new Set<string>();
  const categories: BonusCategory[] = [];
  const words: CategoryWord[] = [];

  const preferredByGroup = new Map<CardGroupIcon, VocabularyCard[]>();
  for (const card of preferredCards) {
    if (card.language !== language) continue;
    const groupId = getCardGroupForCard(card)?.id;
    if (!groupId) continue;
    const cards = preferredByGroup.get(groupId) ?? [];
    cards.push(card);
    preferredByGroup.set(groupId, cards);
  }

  const groupCandidates = shuffle([...CARD_GROUPS]).sort((left, right) =>
    Number((preferredByGroup.get(right.id)?.length ?? 0) > 0) -
    Number((preferredByGroup.get(left.id)?.length ?? 0) > 0),
  );
  for (const group of groupCandidates) {
    const globalCards = getCardsForGroup(group.id, language, catalogCards);
    const preferredIds = new Set((preferredByGroup.get(group.id) ?? []).map((card) => card.id));
    const groupCards = [
      ...(preferredByGroup.get(group.id) ?? []),
      ...globalCards.filter((card) => !preferredIds.has(card.id)),
    ].filter((card) => !usedCardIds.has(card.id));
    if (groupCards.length < 3) continue;

    const selected = groupCards.slice(0, 3);
    const categoryWordIds = selected.map((card, index) => {
      usedCardIds.add(card.id);
      const id = `${seed}-category-${categories.length}-word-${index}`;
      words.push({ id, cardId: card.id, text: card.term });
      return id;
    });

    categories.push({
      id: `${seed}-category-${categories.length}`,
      name: group.id,
      nameKey: group.id,
      wordIds: categoryWordIds,
    });

    if (categories.length === 2) break;
  }

  if (categories.length !== 2) return null;

  return {
    kind: "category-sort",
    categories,
    words: shuffle(words),
  };
}

export function buildImposterBonusQuestion(
  language: LanguageCode,
  seed: string,
  preferredCards: VocabularyCard[] = [],
  catalogCards: readonly VocabularyCard[] = VOCABULARY_CARDS,
): ImposterBonusQuestion | null {
  const preferredIds = new Set(
    preferredCards.filter((card) => card.language === language).map((card) => card.id),
  );
  const relatedGroups = shuffle([...CARD_GROUPS]).filter(
    (candidate) => getCardsForGroup(candidate.id, language, catalogCards).length >= 1,
  );
  const group = relatedGroups.find((candidate) =>
    getCardsForGroup(candidate.id, language, catalogCards).some((card) => preferredIds.has(card.id)),
  ) ?? relatedGroups[0];
  if (!group) return null;

  const relatedCards = [
    ...(preferredCards.filter((card) =>
      card.language === language && getCardGroupForCard(card)?.id === group.id,
    )),
    ...getCardsForGroup(group.id, language, catalogCards).filter((card) => !preferredIds.has(card.id)),
  ];
  const relatedCard = shuffle(relatedCards.filter((card) => preferredIds.has(card.id)))[0]
    ?? shuffle(relatedCards)[0];
  const outsiderGroups = shuffle([...CARD_GROUPS]).filter(
    (candidate) =>
      candidate.id !== group.id &&
      !IMPOSTER_VERB_GROUPS.includes(candidate.id) &&
      getCardsForGroup(candidate.id, language, catalogCards).length >= IMPOSTER_OUTSIDER_WORD_COUNT,
  );
  const outsiderGroup = outsiderGroups.find((candidate) =>
    getCardsForGroup(candidate.id, language, catalogCards).some((card) => preferredIds.has(card.id)),
  ) ?? outsiderGroups[0];
  const outsiderCards = outsiderGroup ? [
    ...preferredCards.filter((card) =>
      card.language === language && getCardGroupForCard(card)?.id === outsiderGroup.id,
    ),
    ...getCardsForGroup(outsiderGroup.id, language, catalogCards).filter((card) => !preferredIds.has(card.id)),
  ] : [];
  const outsiders = [
    ...shuffle(outsiderCards.filter((card) => preferredIds.has(card.id))),
    ...shuffle(outsiderCards.filter((card) => !preferredIds.has(card.id))),
  ].slice(0, IMPOSTER_OUTSIDER_WORD_COUNT);

  if (!relatedCard || outsiders.length !== IMPOSTER_OUTSIDER_WORD_COUNT) return null;

  const options = shuffle([
    {
      id: `${seed}-imposter-related`,
      cardId: relatedCard.id,
      text: relatedCard.term,
      isImposter: false,
    },
    ...outsiders.map((card, index) => ({
      id: `${seed}-imposter-${index}`,
      cardId: card.id,
      text: card.term,
      isImposter: true,
    })),
  ]);

  return {
    kind: "imposter",
    groupId: group.id,
    groupImageSrc: CARD_GROUP_IMAGE_PATHS[group.id],
    options,
    correctOptionId: options.find((option) => !option.isImposter)!.id,
  };
}

export function buildSentenceBonusFromGenerated(
  generated: GeneratedSentenceBonus,
  cards: VocabularyCard[],
  seed: string,
): SentenceOrderBonusQuestion | null {
  const sourceCard = cards.find((card) => card.id === generated.sourceCardId);
  if (!sourceCard || generated.tokens.length < 2) return null;

  const normalizeSentence = (value: string) =>
    value
      .trim()
      .replace(/\s+([,.;!?])/gu, "$1")
      .replace(/\s+/gu, "")
      .toLocaleLowerCase();
  const tokenSentence = generated.tokens.join(" ");
  if (normalizeSentence(tokenSentence) !== normalizeSentence(generated.sentence)) {
    return null;
  }

  const tokens = generated.tokens.map((text, index) => ({
    id: `${seed}-token-${index}`,
    text,
  }));

  const acceptedTokenOrders = [tokens.map((token) => token.id)];
  const primaryTokenKeys = generated.tokens.map(normalizeSentenceToken);

  for (const alternative of generated.alternativeTokenOrders) {
    if (alternative.length !== generated.tokens.length) continue;

    const unusedTokenIndexes = new Set(primaryTokenKeys.map((_, index) => index));
    const tokenOrderIndexes: number[] = [];

    for (const token of alternative) {
      const tokenKey = normalizeSentenceToken(token);
      const matchingIndex = [...unusedTokenIndexes].find(
        (index) => primaryTokenKeys[index] === tokenKey,
      );

      if (matchingIndex === undefined) {
        tokenOrderIndexes.length = 0;
        break;
      }

      unusedTokenIndexes.delete(matchingIndex);
      tokenOrderIndexes.push(matchingIndex);
    }

    if (tokenOrderIndexes.length !== generated.tokens.length || unusedTokenIndexes.size > 0) continue;

    const tokenOrder = tokenOrderIndexes.map((index) => tokens[index]!.id);
    if (tokenOrder.join("|") === acceptedTokenOrders[0]!.join("|")) continue;
    if (!acceptedTokenOrders.some((accepted) => accepted.join("|") === tokenOrder.join("|"))) {
      acceptedTokenOrders.push(tokenOrder);
    }
  }

  return {
    kind: "sentence-order",
    sentence: generated.sentence,
    nativeSentence: generated.nativeSentence,
    tokens,
    acceptedTokenOrders,
    sourceCardId: sourceCard.id,
  };
}

function normalizeSentenceToken(value: string) {
  return value.trim().replace(/\s+/gu, " ").toLocaleLowerCase();
}

export function buildCategoryBonusFromGenerated(
  generated: GeneratedCategoryBonus,
  cards: VocabularyCard[],
  seed: string,
): CategorySortBonusQuestion | null {
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const used = new Set<string>();
  const words: CategoryWord[] = [];
  const categories = generated.categories.map((category, categoryIndex) => {
    const wordIds = category.cardIds.map((cardId, wordIndex) => {
      const card = cardById.get(cardId);
      if (!card || used.has(card.id)) return null;
      used.add(card.id);
      const id = `${seed}-category-${categoryIndex}-word-${wordIndex}`;
      words.push({ id, cardId: card.id, text: card.term });
      return id;
    });

    if (wordIds.some((id): id is null => id === null)) return null;

    return {
      id: `${seed}-category-${categoryIndex}`,
      name: category.name,
      wordIds: wordIds as string[],
    };
  });

  if (categories.some((category) => category === null)) return null;

  return {
    kind: "category-sort",
    categories: categories as BonusCategory[],
    words: shuffle(words),
  };
}

function shuffle<T>(items: T[]) {
  return [...items].sort(() => Math.random() - 0.5);
}
