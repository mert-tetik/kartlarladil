import { getStudyLocale } from "@/features/cards/card-localization";
import {
  buildQuizQuestion,
  buildListeningQuizQuestion,
  buildDefinitionQuizQuestion,
  buildSentenceCompletionQuizQuestion,
  buildTrueFalseQuizQuestion,
  getTierRequirement,
  shouldUseSentenceCompletionQuestion,
  shouldUseListeningQuestion,
  shouldUseDefinitionQuestion,
  shouldUseTrueFalseQuestion,
} from "@/features/quiz/quiz-engine";
import { moveLearningQuestionsToEnd } from "@/features/quiz/quiz-deck-order";
import { buildGroupQuestion, shouldUseGroupQuestion } from "@/features/quiz/group-question";
import {
  buildFallbackCategoryBonusQuestion,
  buildFallbackSentenceOrderQuestion,
  buildImposterBonusQuestion,
  buildMatchingBonusQuestion,
  type BonusQuestion,
  type BonusQuestionKind,
} from "@/features/quiz/bonus-questions";
import {
  BONUS_QUESTION_TYPE_WEIGHTS,
  getBonusQuestionProbability,
} from "@/features/quiz/bonus-question-constants";
import { getAiPracticeCharacters } from "@/features/ai-practice/ai-practice-data";
import type { InventoryCard, LanguageCode, LocaleCode, PracticeMode, VocabularyCard } from "@/types/domain";
import {
  getLearnedCardNextReviewAt,
  getLocalCardStudyRecord,
  isLearnedCardDue,
  type LocalCardStudyMap,
} from "@/features/inventory/local-card-study-scheduler";
import type {
  PreparedBonusPlan,
  PreparedQuizPool,
  QuizItem,
  QuizPoolProgressUpdate,
} from "@/features/quiz/quiz-pool-types";
import {
  createQuizFeatureRandom,
  selectDeckAdditionCards,
  selectEasyLearningCatalogCandidates,
} from "@/features/quiz/quiz-pool-feature-cards";

export type NormalQuestionType =
  | "choice"
  | "listening"
  | "definition"
  | "text"
  | "true-false"
  | "sentence-completion"
  | "group"
  | null;

export interface QuizPoolInput {
  key: string;
  seed: string;
  cards: InventoryCard[];
  customCards: VocabularyCard[];
  language: LanguageCode;
  mode: PracticeMode;
  locale: LocaleCode;
  normalQuestionType: NormalQuestionType;
  bonusAfterEachNormalQuestion: boolean;
  studyByCardId?: LocalCardStudyMap;
  reviewNow?: number;
}

export interface QuizPoolCandidateDiagnostics {
  inventoryCount: number;
  catalogCardCount: number;
  joinedCatalogMatches: number;
  targetLanguageMatches: number;
  modeStatusMatches: number;
  afterReviewFilterCount: number;
  eligibleSourceCount: number;
  candidateInventoryMatches: number;
  inputLanguage: LanguageCode;
  mode: PracticeMode;
}

export interface QuizPoolPerformanceDiagnostics {
  candidateSelectionMs: number;
  questionConstructionMs: number;
  bonusConstructionMs: number;
  progressDispatchMs: number;
  eventLoopYieldMs: number;
  poolTotalMs: number;
  firstQuestionBuildMs: number | null;
  firstQuestionType: string | null;
  candidateCount: number;
  builtQuestionCount: number;
}

const BONUS_QUESTION_KINDS: readonly BonusQuestionKind[] = [
  "matching",
  "sentence-order",
  "category-sort",
  "imposter",
];

function shuffle<T>(items: T[]) {
  return [...items].sort(() => Math.random() - 0.5);
}

function createSeededRandom(seed: string) {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    state ^= seed.charCodeAt(index);
    state = Math.imul(state, 16777619);
  }

  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function getBonusKind(excludedKinds: ReadonlySet<BonusQuestionKind>): BonusQuestionKind {
  const availableKinds = BONUS_QUESTION_KINDS.filter(
    (kind) => kind === "matching" || !excludedKinds.has(kind),
  );
  const totalWeight = availableKinds.reduce(
    (total, kind) => total + BONUS_QUESTION_TYPE_WEIGHTS[kind],
    0,
  );
  let roll = Math.random() * totalWeight;

  for (const kind of availableKinds) {
    roll -= BONUS_QUESTION_TYPE_WEIGHTS[kind];
    if (roll < 0) return kind;
  }
  return "matching";
}

function buildFallbackBonusQuestion(
  kind: BonusQuestionKind,
  cards: VocabularyCard[],
  language: LanguageCode,
  locale: LocaleCode,
  seed: string,
  catalogCards: readonly VocabularyCard[],
  learnedCards: VocabularyCard[] = [],
): BonusQuestion | null {
  if (kind === "matching") return buildMatchingBonusQuestion(cards, locale, seed, learnedCards);
  if (kind === "sentence-order") return buildFallbackSentenceOrderQuestion(cards, seed, catalogCards, locale);
  if (kind === "category-sort") return buildFallbackCategoryBonusQuestion(language, seed, catalogCards, cards);
  return buildImposterBonusQuestion(language, seed, catalogCards, cards);
}

function getCardMap(customCards: VocabularyCard[], catalogCards: readonly VocabularyCard[]) {
  const customBySourceKey = new Map(customCards.map((card) => [card.sourceKey, card]));
  const cards = [
    ...catalogCards.filter((card) => !customBySourceKey.has(card.sourceKey)),
    ...customCards,
  ];
  return new Map(cards.flatMap((card) => [[card.id, card] as const, [card.sourceKey, card] as const]));
}

function getRandomCharacter() {
  const characters = getAiPracticeCharacters();
  return characters[Math.floor(Math.random() * characters.length)];
}

function yieldToEventLoop() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

type QuizPoolCandidate = {
  card: VocabularyCard;
  inventoryCard: InventoryCard;
  willLearn: boolean;
};

const QUIZ_POOL_PROGRESS_BATCH_SIZE = 2;

export async function buildQuizPool(
  input: QuizPoolInput,
  catalogCards: VocabularyCard[],
  shouldCancel: () => boolean = () => false,
  onProgress?: (update: QuizPoolProgressUpdate) => void,
  onDiagnostics?: (diagnostics: QuizPoolCandidateDiagnostics) => void,
  onPerformanceDiagnostics?: (diagnostics: QuizPoolPerformanceDiagnostics) => void,
): Promise<PreparedQuizPool> {
  const profilingEnabled = Boolean(onPerformanceDiagnostics);
  const now = () => profilingEnabled ? performance.now() : 0;
  const poolStartedAt = now();
  let candidateSelectionMs = 0;
  let questionConstructionMs = 0;
  let bonusConstructionMs = 0;
  let progressDispatchMs = 0;
  let eventLoopYieldMs = 0;
  let firstQuestionBuildMs: number | null = null;
  let firstQuestionType: string | null = null;
  let builtQuestionCount = 0;
  const {
    key,
    seed,
    cards,
    customCards,
    language,
    mode,
    locale,
    normalQuestionType,
    bonusAfterEachNormalQuestion,
    studyByCardId = {},
    reviewNow = Date.now(),
  } = input;
  const cardById = getCardMap(customCards, catalogCards);
  const inventoryById = new Map(cards.map((item) => [item.cardId, item]));
  const joined = cards.flatMap((inventory) => {
    const card = cardById.get(inventory.cardId);
    return card ? [{ inventory, card }] : [];
  });
  const targetLanguageEntries = joined.filter(({ card }) => card.language === language);
  const modeStatusEntries = targetLanguageEntries.filter(({ inventory }) =>
    inventory.status.trim().toLowerCase() === mode,
  );
  const sourceEntries = modeStatusEntries.filter(({ inventory, card }) => {
    if (mode !== "learned") return true;
    const study = getLocalCardStudyRecord(studyByCardId, inventory.cardId, card.id, card.sourceKey);
    return isLearnedCardDue(study, reviewNow);
  });
  const randomizedSource = shuffle(sourceEntries);
  const prioritizedSource = randomizedSource.sort((left, right) => {
    if (mode === "active") {
      const leftHasNoProgress = left.inventory.correctCount === 0;
      const rightHasNoProgress = right.inventory.correctCount === 0;
      if (leftHasNoProgress !== rightHasNoProgress) {
        return leftHasNoProgress ? -1 : 1;
      }
    }

    const leftStudy = getLocalCardStudyRecord(studyByCardId, left.inventory.cardId, left.card.id, left.card.sourceKey);
    const rightStudy = getLocalCardStudyRecord(studyByCardId, right.inventory.cardId, right.card.id, right.card.sourceKey);
    const leftPriority = mode === "learned"
      ? getLearnedCardNextReviewAt(leftStudy) ?? Number.NEGATIVE_INFINITY
      : leftStudy?.lastStudiedAt ? Date.parse(leftStudy.lastStudiedAt) : Number.NEGATIVE_INFINITY;
    const rightPriority = mode === "learned"
      ? getLearnedCardNextReviewAt(rightStudy) ?? Number.NEGATIVE_INFINITY
      : rightStudy?.lastStudiedAt ? Date.parse(rightStudy.lastStudiedAt) : Number.NEGATIVE_INFINITY;
    return mode === "learned"
      ? leftPriority - rightPriority
      : rightPriority - leftPriority;
  });
  const source = prioritizedSource.map(({ card }) => card);
  const maxRegularCount = Math.min(50, source.length);
  const listeningCards = [...catalogCards, ...source];
  const shuffled = source.slice(0, maxRegularCount);
  const candidates = shuffled.flatMap((card): QuizPoolCandidate[] => {
    const inventoryCard = inventoryById.get(card.id) ?? inventoryById.get(card.sourceKey);
    if (!inventoryCard) return [];

    const willLearn = normalQuestionType
      ? inventoryCard.status !== "learned" && inventoryCard.correctCount + 1 >= getTierRequirement(card.tier)
      : inventoryCard.status !== "learned" && inventoryCard.correctCount + 1 >= getTierRequirement(card.tier);

    return [{ card, inventoryCard, willLearn }];
  });
  onDiagnostics?.({
    inventoryCount: cards.length,
    catalogCardCount: catalogCards.length,
    joinedCatalogMatches: joined.length,
    targetLanguageMatches: targetLanguageEntries.length,
    modeStatusMatches: modeStatusEntries.length,
    afterReviewFilterCount: sourceEntries.length,
    eligibleSourceCount: source.length,
    candidateInventoryMatches: candidates.length,
    inputLanguage: language,
    mode,
  });
  if (profilingEnabled) candidateSelectionMs = now() - poolStartedAt;
  const orderedCandidates = moveLearningQuestionsToEnd(candidates);
  const bonusInventoryCards = joined.filter(({ inventory, card }) =>
    card.language === language && (mode !== "learned" || isLearnedCardDue(
      getLocalCardStudyRecord(studyByCardId, inventory.cardId, card.id, card.sourceKey),
      reviewNow,
    )),
  );
  const bonusCards = bonusInventoryCards.map(({ card }) => card);
  const bonusLearnedCards = bonusInventoryCards
    .filter(({ inventory }) => inventory.status.trim().toLowerCase() === "learned")
    .map(({ card }) => card);
  let deckAdditionCards: VocabularyCard[] = [];
  let easyLearningCatalogCandidates: VocabularyCard[] = [];
  let featureCardsPrepared = false;
  const forceBonusAfterEachQuestion = bonusAfterEachNormalQuestion && !normalQuestionType;
  const usedNonMatchingBonusKinds = new Set<BonusQuestionKind>();
  const regularItems: QuizItem[] = [];
  const bonusPlans: PreparedBonusPlan[] = [];
  let pendingRegularItems: QuizItem[] = [];
  let pendingBonusPlans: PreparedBonusPlan[] = [];
  let metadataSent = false;

  const emitProgress = (includeMetadata: boolean) => {
    if (!onProgress) return;

    const dispatchStartedAt = now();
    const update: QuizPoolProgressUpdate = {
      totalCandidateCount: candidates.length,
      regularItems: pendingRegularItems,
      bonusPlans: pendingBonusPlans,
      ...(includeMetadata ? {
        metadata: {
          bonusCards,
          bonusLearnedCards,
          deckAdditionCards,
          easyLearningCatalogCandidates,
        },
      } : {}),
    };
    onProgress(update);
    pendingRegularItems = [];
    pendingBonusPlans = [];
    metadataSent = true;
    if (profilingEnabled) progressDispatchMs += now() - dispatchStartedAt;
  };

  const prepareFeatureCards = () => {
    if (featureCardsPrepared) return;
    const featureRandomSeed = `${seed}:${Date.now()}`;
    deckAdditionCards = selectDeckAdditionCards(
      cards,
      language,
      catalogCards,
      customCards,
      createQuizFeatureRandom(`${featureRandomSeed}:deck-addition`),
    );
    easyLearningCatalogCandidates = selectEasyLearningCatalogCandidates(
      cards,
      language,
      catalogCards,
      createQuizFeatureRandom(`${featureRandomSeed}:easy-learning`),
    );
    featureCardsPrepared = true;
  };

  emitProgress(true);

  for (const candidate of orderedCandidates) {
    if (shouldCancel()) throw new DOMException("Quiz preparation cancelled", "AbortError");
    const { card, inventoryCard, willLearn } = candidate;
    const answerLocale = getStudyLocale(card.language, locale);
    let built: QuizItem | null = null;
    const questionStartedAt = now();

    if (normalQuestionType) {
      switch (normalQuestionType) {
        case "choice":
          built = { card, inventoryCard, questionType: "choice", question: buildQuizQuestion(card, catalogCards, answerLocale), willLearn };
          break;
        case "listening": {
          const question = buildListeningQuizQuestion(card, listeningCards);
          built = question ? { card, inventoryCard, questionType: "listening", question, willLearn } : null;
          break;
        }
        case "definition": {
          const question = buildDefinitionQuizQuestion(card, catalogCards, answerLocale);
          built = question ? { card, inventoryCard, questionType: "definition", question, willLearn } : null;
          break;
        }
        case "text":
          built = { card, inventoryCard, questionType: "text", question: { correctAnswer: card.term }, willLearn };
          break;
        case "true-false":
          built = { card, inventoryCard, questionType: "true-false", question: buildTrueFalseQuizQuestion(card, catalogCards, answerLocale), willLearn };
          break;
        case "sentence-completion": {
          const question = buildSentenceCompletionQuizQuestion(card, catalogCards);
          built = question ? { card, inventoryCard, questionType: "sentence-completion", question, character: getRandomCharacter(), willLearn } : null;
          break;
        }
        case "group": {
          const question = buildGroupQuestion(card, catalogCards, createSeededRandom(`${seed}-group-${card.id}`));
          built = question ? { card, inventoryCard, questionType: "group", question, character: getRandomCharacter(), willLearn } : null;
          break;
        }
      }
    } else {
      const isLearningQuestion = mode === "active" && willLearn;
      if (isLearningQuestion && shouldUseDefinitionQuestion()) {
        const question = buildDefinitionQuizQuestion(card, catalogCards, answerLocale);
        if (question) built = { card, inventoryCard, questionType: "definition", question, willLearn: true };
      }
      if (!built && isLearningQuestion) {
        built = { card, inventoryCard, questionType: "text", question: { correctAnswer: card.term }, willLearn: true };
      }
      if (!built) {
        const question = shouldUseSentenceCompletionQuestion(isLearningQuestion)
          ? buildSentenceCompletionQuizQuestion(card, catalogCards)
          : null;
        if (question) {
          built = { card, inventoryCard, questionType: "sentence-completion", question, character: getRandomCharacter(), willLearn: false };
        }
      }
      if (!built) {
        const groupRandom = createSeededRandom(`${seed}-group-${card.id}`);
        const question = shouldUseGroupQuestion(groupRandom) ? buildGroupQuestion(card, catalogCards, groupRandom) : null;
        if (question) built = { card, inventoryCard, questionType: "group", question, character: getRandomCharacter(), willLearn: false };
      }
      if (!built && shouldUseTrueFalseQuestion(inventoryCard, mode)) {
        built = { card, inventoryCard, questionType: "true-false", question: buildTrueFalseQuizQuestion(card, catalogCards, answerLocale), willLearn: false };
      }
      if (!built && shouldUseListeningQuestion()) {
        const question = buildListeningQuizQuestion(card, listeningCards);
        if (question) built = { card, inventoryCard, questionType: "listening", question, willLearn: false };
      }
      if (!built) {
        built = { card, inventoryCard, questionType: "choice", question: buildQuizQuestion(card, catalogCards, answerLocale), willLearn: false };
      }
    }
    if (profilingEnabled) questionConstructionMs += now() - questionStartedAt;
    if (built) {
      if (firstQuestionBuildMs === null && profilingEnabled) {
        firstQuestionBuildMs = now() - poolStartedAt;
        firstQuestionType = built.questionType;
      }
      builtQuestionCount += 1;
      const index = regularItems.length;
      regularItems.push(built);
      pendingRegularItems.push(built);

      const bonusStartedAt = now();
      const preferredKind = getBonusKind(usedNonMatchingBonusKinds);
      const candidateKinds = [
        preferredKind,
        ...shuffle(BONUS_QUESTION_KINDS.filter((kind) => kind !== preferredKind && (kind === "matching" || !usedNonMatchingBonusKinds.has(kind)))),
      ];
      let selectedKind = preferredKind;
      let selectedFallback: BonusQuestion | null = null;
      for (const candidateKind of candidateKinds) {
        const fallback = buildFallbackBonusQuestion(
          candidateKind,
          bonusCards,
          language,
          locale,
          `${seed}-bonus-${candidateKind}-${index}`,
          catalogCards,
          bonusLearnedCards,
        );
        if (fallback) {
          selectedKind = candidateKind;
          selectedFallback = fallback;
          break;
        }
      }
      const selectedForMaxDeck = Boolean(
        selectedFallback && (forceBonusAfterEachQuestion || Math.random() < getBonusQuestionProbability(index)),
      );
      if (selectedForMaxDeck && selectedKind !== "matching") usedNonMatchingBonusKinds.add(selectedKind);
      const bonusPlan = { index, kind: selectedKind, fallback: selectedFallback, selectedForMaxDeck };
      bonusPlans.push(bonusPlan);
      pendingBonusPlans.push(bonusPlan);
      if (profilingEnabled) bonusConstructionMs += now() - bonusStartedAt;

      if (pendingRegularItems.length >= QUIZ_POOL_PROGRESS_BATCH_SIZE) {
        emitProgress(false);
        // The first complete question batch is enough to start a quiz. Keep
        // result-only/easy-learning candidate scans behind that quick-start
        // boundary, then publish their metadata as a separate worker update.
        if (!featureCardsPrepared) {
          prepareFeatureCards();
          emitProgress(true);
        }
      }
    }
    const yieldStartedAt = now();
    await yieldToEventLoop();
    if (profilingEnabled) eventLoopYieldMs += now() - yieldStartedAt;
  }

  if (!metadataSent || pendingRegularItems.length > 0) emitProgress(false);
  if (!featureCardsPrepared) {
    prepareFeatureCards();
    emitProgress(true);
  }

  if (shouldCancel()) throw new DOMException("Quiz preparation cancelled", "AbortError");
  if (onPerformanceDiagnostics) {
    try {
      onPerformanceDiagnostics({
        candidateSelectionMs,
        questionConstructionMs,
        bonusConstructionMs,
        progressDispatchMs,
        eventLoopYieldMs,
        poolTotalMs: now() - poolStartedAt,
        firstQuestionBuildMs,
        firstQuestionType,
        candidateCount: candidates.length,
        builtQuestionCount,
      });
    } catch {
      // Optional profiling must never fail quiz preparation.
    }
  }
  return {
    key,
    regularItems,
    bonusCards,
    bonusLearnedCards,
    deckAdditionCards,
    easyLearningCatalogCandidates,
    bonusPlans,
    totalCandidateCount: candidates.length,
    metadataReady: true,
    complete: true,
  };
}
