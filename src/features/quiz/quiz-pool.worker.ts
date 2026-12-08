/// <reference lib="webworker" />

import { buildQuizPool, type QuizPoolPerformanceDiagnostics } from "@/features/quiz/quiz-pool-engine";
import type { QuizPoolWorkerRequest, QuizPoolWorkerResponse } from "@/features/quiz/quiz-pool-worker-protocol";
import { LANGUAGE_CODES } from "@/data/languages";
import { getStudyLocale } from "@/features/cards/card-localization";
import {
  applyQuizPoolWorkerDefinitions,
  applyQuizPoolWorkerExamples,
  applyQuizPoolWorkerTranslations,
  initializeQuizPoolWorkerCatalogCore,
  isQuizPoolWorkerCatalogInitialized,
  VOCABULARY_CARDS,
  type QuizWorkerCatalogManifest,
  type QuizWorkerCoreRow,
  type QuizWorkerDefinitionPayload,
  type QuizWorkerExampleCardRow,
} from "@/features/quiz/quiz-pool-worker-catalog";

const workerScope = self as DedicatedWorkerGlobalScope;
const isQuizWorkerProfilingEnabled =
  typeof __FOXIESDECK_QUIZ_WORKER_PROFILE__ !== "undefined" &&
  __FOXIESDECK_QUIZ_WORKER_PROFILE__;

// Opt-in diagnostic for isolated migration profiling builds only. Static imports
// have already loaded and evaluated before this signal, so the delta to the
// first pool update separates worker module startup from pool preparation.
if (isQuizWorkerProfilingEnabled) {
  workerScope.postMessage({ id: 0, ready: true, readyAt: performance.now() });
}

type LoadedAsset = {
  path: string;
  contentLength: string | null;
  transferMs: number;
  decompressMs: number;
  parseMs: number;
  applyMs?: number;
  constructMs?: number;
};

type CatalogLoadResult = {
  totalMs: number;
  assets: LoadedAsset[];
  manifestContentLength: string | null;
};

let catalogManifest: QuizWorkerCatalogManifest | null = null;
let baseCatalogPromise: Promise<LoadedAsset> | null = null;
const loadedTranslationLocales = new Set<string>();
const loadedDefinitionLocales = new Set<string>();
const loadedExampleLanguages = new Set<string>();

async function fetchJsonAsset<T>(path: string): Promise<{ value: T; asset: LoadedAsset }> {
  const startedAt = performance.now();
  const response = await fetch(new URL(path, workerScope.location.origin));
  if (!response.ok) throw new Error(`Quiz catalog asset failed (${response.status}): ${path}`);
  const contentLengthHeader = response.headers.get("content-length");
  const contentLength = contentLengthHeader?.split(",", 1)[0]?.trim() || null;
  const contentEncoding = response.headers.get("content-encoding")
    ?.split(",")
    .map((encoding) => encoding.trim().toLowerCase()) ?? [];
  let text: string;
  let transferMs: number;
  let decompressMs = 0;

  if (contentEncoding.includes("gzip")) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("This WebView cannot decompress the packaged quiz catalog.");
    }
    const compressedBody = await response.arrayBuffer();
    const bodyReceivedAt = performance.now();
    const decompressionStartedAt = bodyReceivedAt;
    const decompressedBody = new Blob([compressedBody])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    text = await new Response(decompressedBody).text();
    decompressMs = performance.now() - decompressionStartedAt;
    transferMs = bodyReceivedAt - startedAt;
  } else {
    text = await response.text();
    transferMs = performance.now() - startedAt;
  }

  const parsedAt = performance.now();
  const value = JSON.parse(text) as T;
  const finishedAt = performance.now();
  return {
    value,
    asset: {
      path,
      contentLength,
      transferMs,
      decompressMs,
      parseMs: finishedAt - parsedAt,
    },
  };
}

async function ensureManifest() {
  if (catalogManifest) return { manifest: catalogManifest, asset: null as LoadedAsset | null };
  if (typeof __FOXIESDECK_VITE_QUIZ_WORKER_CATALOG_URL__ === "undefined") {
    return { manifest: null, asset: null as LoadedAsset | null };
  }
  const result = await fetchJsonAsset<QuizWorkerCatalogManifest>(__FOXIESDECK_VITE_QUIZ_WORKER_CATALOG_URL__);
  if (result.value.version !== 1 || typeof result.value.assets?.core !== "string") {
    throw new Error("Quiz catalog manifest has an invalid shape");
  }
  catalogManifest = result.value;
  return { manifest: catalogManifest, asset: result.asset };
}

function getRequiredTranslationLocales(language: QuizPoolWorkerRequest["input"]["language"], locale: QuizPoolWorkerRequest["input"]["locale"]) {
  const answerLocale = getStudyLocale(language, locale);
  return [...new Set(LANGUAGE_CODES.map((candidateLanguage) => getStudyLocale(candidateLanguage, answerLocale)))];
}

function getRequiredExampleLanguages(language: QuizPoolWorkerRequest["input"]["language"], locale: QuizPoolWorkerRequest["input"]["locale"]) {
  const fallbackLanguage = language === locale ? getStudyLocale(language, locale) : locale;
  return [...new Set([language, fallbackLanguage])];
}

async function ensureQuizWorkerCatalog(input: QuizPoolWorkerRequest["input"]): Promise<CatalogLoadResult> {
  const startedAt = performance.now();
  const assets: LoadedAsset[] = [];
  const { manifest, asset: manifestAsset } = await ensureManifest();

  if (!manifest) {
    // Next.js workers retain their existing static catalog imports. Only Vite's
    // Android worker replaces the catalog with lazy packaged assets.
    return { totalMs: performance.now() - startedAt, assets, manifestContentLength: null };
  }
  if (manifestAsset) assets.push(manifestAsset);

  let coreAssetPromise: Promise<LoadedAsset | null> = Promise.resolve(null);
  if (!isQuizPoolWorkerCatalogInitialized()) {
    if (!baseCatalogPromise) {
      baseCatalogPromise = (async () => {
        const { value, asset } = await fetchJsonAsset<QuizWorkerCoreRow[]>(manifest.assets.core);
        if (!Array.isArray(value) || value.length !== manifest.cardCount) {
          throw new Error("Quiz core catalog does not match its manifest");
        }
        const constructionStartedAt = performance.now();
        initializeQuizPoolWorkerCatalogCore(value);
        asset.constructMs = performance.now() - constructionStartedAt;
        return asset;
      })().catch((error: unknown) => {
        baseCatalogPromise = null;
        throw error;
      });
    }
    coreAssetPromise = baseCatalogPromise;
  }

  const translationLocales = getRequiredTranslationLocales(input.language, input.locale);
  const translationLoads = translationLocales.filter((locale) => !loadedTranslationLocales.has(locale)).map(async (locale) => {
    const path = manifest.assets.translations[locale];
    if (!path) throw new Error(`Quiz translation catalog is missing locale ${locale}`);
    const { value, asset } = await fetchJsonAsset<string[]>(path);
    if (!Array.isArray(value)) throw new Error(`Quiz translation catalog ${locale} has an invalid shape`);
    return { locale, values: value, asset };
  });

  const definitionLocale = getStudyLocale(input.language, input.locale);
  const definitionLoad = !loadedDefinitionLocales.has(definitionLocale)
    ? (async () => {
    const path = manifest.assets.definitions[definitionLocale];
    if (!path) throw new Error(`Quiz definition catalog is missing locale ${definitionLocale}`);
    const { value, asset } = await fetchJsonAsset<QuizWorkerDefinitionPayload>(path);
    if (!value || typeof value.shared !== "object" || !Array.isArray(value.cardOverrides)) {
      throw new Error(`Quiz definition catalog ${definitionLocale} has an invalid shape`);
    }
    return { locale: definitionLocale, payload: value, asset };
  })()
    : Promise.resolve(null);

  const exampleLoads = getRequiredExampleLanguages(input.language, input.locale)
    .filter((language) => !loadedExampleLanguages.has(language))
    .map(async (language) => {
    const path = manifest.assets.examples[language];
    if (!path) throw new Error(`Quiz example catalog is missing language ${language}`);
    const { value, asset } = await fetchJsonAsset<QuizWorkerExampleCardRow[]>(path);
    if (!Array.isArray(value)) throw new Error(`Quiz example catalog ${language} has an invalid shape`);
    return { language, rows: value, asset };
  });

  const [coreAsset, translationResults, definitionResult, exampleResults] = await Promise.all([
    coreAssetPromise,
    Promise.all(translationLoads),
    definitionLoad,
    Promise.all(exampleLoads),
  ]);
  if (coreAsset) assets.push(coreAsset);

  for (const result of translationResults) {
    const applyStartedAt = performance.now();
    applyQuizPoolWorkerTranslations(result.locale, result.values);
    result.asset.applyMs = performance.now() - applyStartedAt;
    loadedTranslationLocales.add(result.locale);
    assets.push(result.asset);
  }

  if (definitionResult) {
    const applyStartedAt = performance.now();
    applyQuizPoolWorkerDefinitions(definitionResult.locale, definitionResult.payload);
    definitionResult.asset.applyMs = performance.now() - applyStartedAt;
    loadedDefinitionLocales.add(definitionResult.locale);
    assets.push(definitionResult.asset);
  }

  for (const result of exampleResults) {
    const applyStartedAt = performance.now();
    applyQuizPoolWorkerExamples(result.language, result.rows);
    result.asset.applyMs = performance.now() - applyStartedAt;
    loadedExampleLanguages.add(result.language);
    assets.push(result.asset);
  }

  return {
    totalMs: performance.now() - startedAt,
    assets,
    manifestContentLength: manifestAsset?.contentLength ?? null,
  };
}

workerScope.onmessage = async (event: MessageEvent<QuizPoolWorkerRequest>) => {
  const request = event.data;
  if (!request || !Number.isSafeInteger(request.id) || !request.input) return;

  try {
    const catalog = await ensureQuizWorkerCatalog(request.input);
    if (isQuizWorkerProfilingEnabled) {
      workerScope.postMessage({
        id: 0,
        catalogReady: true,
        catalogLoadMs: catalog.totalMs,
        catalogAssets: catalog.assets,
        catalogContentLength: catalog.assets.reduce((sum, asset) => sum + Number(asset.contentLength ?? 0), 0),
        catalogManifestContentLength: catalog.manifestContentLength,
        catalogCardCount: VOCABULARY_CARDS.length,
      });
    }
    const poolStartedAt = performance.now();
    let firstQuestionBuildMs: number | null = null;
    let firstQuestionType: string | null = null;
    let poolStages: QuizPoolPerformanceDiagnostics | null = null;
    let totalCandidateCount: number | null = null;
    await buildQuizPool(
      { ...request.input, key: "worker-result" },
      undefined,
      (update) => {
        totalCandidateCount = update.totalCandidateCount;
        if (firstQuestionBuildMs === null && update.regularItems.length > 0) {
          firstQuestionBuildMs = performance.now() - poolStartedAt;
          firstQuestionType = update.regularItems[0]?.questionType ?? null;
        }
        const response: QuizPoolWorkerResponse = { id: request.id, update };
        workerScope.postMessage(response);
      },
      (diagnostics) => {
        if (isQuizWorkerProfilingEnabled) {
          workerScope.postMessage({ id: 0, candidateDiagnostics: diagnostics });
        }
      },
      VOCABULARY_CARDS,
      isQuizWorkerProfilingEnabled ? (diagnostics) => {
        poolStages = diagnostics;
        firstQuestionBuildMs = diagnostics.firstQuestionBuildMs;
        firstQuestionType = diagnostics.firstQuestionType;
      } : undefined,
    );
    if (isQuizWorkerProfilingEnabled) {
      workerScope.postMessage({
        id: 0,
        poolComplete: true,
        poolBuildMs: performance.now() - poolStartedAt,
        firstQuestionBuildMs,
        firstQuestionType,
        totalCandidateCount,
        poolStages,
      });
    }
    const response: QuizPoolWorkerResponse = { id: request.id, complete: true };
    workerScope.postMessage(response);
  } catch (error) {
    const response: QuizPoolWorkerResponse = {
      id: request.id,
      error: error instanceof Error ? error.message : "Quiz preparation failed",
    };
    workerScope.postMessage(response);
  }
};
