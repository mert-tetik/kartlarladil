import { useSyncExternalStore } from "react";
import { getVocabularyCatalogVersion, subscribeVocabularyCatalog } from "./card-catalog-runtime";

export function useVocabularyCatalogVersion() {
  return useSyncExternalStore(
    subscribeVocabularyCatalog,
    getVocabularyCatalogVersion,
    () => 0,
  );
}
