import { LANGUAGE_CODES } from "@/data/languages";
import type { LanguageCode } from "@/types/domain";
import { CARD_GROUPS, type CardGroupIcon } from "@/features/cards/card-group-definitions";
import {
  hydrateCardGroupAssetCard,
  type CardGroupCatalogAsset,
} from "@/features/cards/card-group-assets";
import type { CardGroupCatalogById } from "@/features/cards/card-group-runtime";

interface CardGroupCatalogManifest {
  version: 1;
  languages: Partial<Record<LanguageCode, string>>;
}

const catalogByLanguage = new Map<LanguageCode, Promise<CardGroupCatalogById>>();
let manifestPromise: Promise<CardGroupCatalogManifest> | null = null;

function isValidManifest(value: unknown): value is CardGroupCatalogManifest {
  if (!value || typeof value !== "object") return false;
  const manifest = value as Partial<CardGroupCatalogManifest>;
  return manifest.version === 1 && Boolean(manifest.languages && typeof manifest.languages === "object");
}

function loadManifest(): Promise<CardGroupCatalogManifest> {
  manifestPromise ??= fetch("/_vite-poc/assets/card-group-catalog-manifest.json", {
    credentials: "same-origin",
    cache: "force-cache",
  }).then(async (response) => {
    if (!response.ok) throw new Error(`Card-group manifest request failed (${response.status}).`);
    const value: unknown = await response.json();
    if (!isValidManifest(value)) throw new Error("Card-group manifest is invalid.");
    return value;
  }).catch((error: unknown) => {
    manifestPromise = null;
    throw error;
  });
  return manifestPromise;
}

async function readJsonResponse(response: Response): Promise<unknown> {
  const encodings = response.headers.get("content-encoding")
    ?.split(",")
    .map((encoding) => encoding.trim().toLowerCase()) ?? [];
  if (!encodings.includes("gzip")) return response.json();
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This WebView cannot decompress the packaged card-group catalog.");
  }

  if (!response.body) throw new Error("This WebView returned an empty card-group catalog asset.");
  const decompressedStream = response.body.pipeThrough(new DecompressionStream("gzip"));
  const jsonText = await new Response(decompressedStream).text();
  return JSON.parse(jsonText) as unknown;
}

async function loadLanguageCatalog(language: LanguageCode): Promise<CardGroupCatalogById> {
  const manifest = await loadManifest();
  const assetUrl = manifest.languages[language];
  const expectedAssetPrefix = `/_vite-poc/assets/card-group-catalog-${language}-`;
  if (typeof assetUrl !== "string"
    || !assetUrl.startsWith(expectedAssetPrefix)
    || !/^[a-f0-9]{16}\.json\.gzbin$/u.test(assetUrl.slice(expectedAssetPrefix.length))) {
    throw new Error("Card-group language catalog is missing from this app bundle.");
  }

  const response = await fetch(assetUrl, { credentials: "same-origin", cache: "force-cache" });
  if (!response.ok) throw new Error(`Card-group catalog request failed (${response.status}).`);
  const value: unknown = await readJsonResponse(response);
  if (!value || typeof value !== "object") throw new Error("Card-group catalog is invalid.");
  const catalog = value as Partial<CardGroupCatalogAsset>;
  if (catalog.version !== 1 || catalog.language !== language || !catalog.groups) {
    throw new Error("Card-group catalog metadata does not match the requested language.");
  }

  return Object.fromEntries(CARD_GROUPS.map(({ id }) => {
    const cards = catalog.groups?.[id];
    if (!Array.isArray(cards)) throw new Error(`Card-group catalog is missing ${id}.`);
    return [id, cards.map(hydrateCardGroupAssetCard)];
  })) as CardGroupCatalogById;
}

export function loadCardGroupsForLanguage(language: LanguageCode): Promise<CardGroupCatalogById> {
  if (!LANGUAGE_CODES.includes(language)) return Promise.reject(new Error("Unsupported card-group language."));
  let pending = catalogByLanguage.get(language);
  if (!pending) {
    pending = loadLanguageCatalog(language).catch((error: unknown) => {
      catalogByLanguage.delete(language);
      throw error;
    });
    catalogByLanguage.set(language, pending);
  }
  return pending;
}

export type { CardGroupIcon };
