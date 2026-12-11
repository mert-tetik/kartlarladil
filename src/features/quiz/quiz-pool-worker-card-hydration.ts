import type { VocabularyCard } from "@/types/domain";

type CardResolver = (cardId: string) => VocabularyCard | undefined;

/** Restore authoritative display fields on card-shaped values crossing from the compact quiz worker. */
export function hydrateQuizWorkerCards<T>(value: T, resolveCard: CardResolver): T {
  if (Array.isArray(value)) {
    return value.map((item) => hydrateQuizWorkerCards(item, resolveCard)) as T;
  }
  if (!value || typeof value !== "object") return value;

  const candidate = value as Partial<VocabularyCard>;
  if (
    typeof candidate.id === "string" &&
    typeof candidate.sourceKey === "string" &&
    typeof candidate.language === "string" &&
    typeof candidate.term === "string"
  ) {
    return (resolveCard(candidate.id) ?? value) as T;
  }

  const hydrated = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, hydrateQuizWorkerCards(child, resolveCard)]),
  );
  return hydrated as T;
}
