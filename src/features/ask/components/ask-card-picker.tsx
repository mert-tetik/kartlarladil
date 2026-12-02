"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, HelpCircle, Loader2, Search, X } from "lucide-react";
import { LANGUAGE_BY_CODE } from "@/data/languages";
import { getCardTranslation, getSearchableCardText } from "@/features/cards/card-localization";
import { joinInventoryCards } from "@/features/inventory/inventory-selectors";
import { useInventoryStore } from "@/features/inventory/inventory-store";
import { getLanguageDisplayName, getTierLabel } from "@/i18n/labels";
import { useLocale, useT } from "@/i18n/locale-provider";
import { cn } from "@/lib/utils";
import type { VocabularyCard } from "@/types/domain";

export function AskCardQuestionButton({
  open,
  disabled,
  onClick,
}: {
  open: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const t = useT();

  return (
    <div className="pointer-events-none absolute bottom-[calc(100%+0.5rem)] right-3 z-30 flex max-w-[calc(100%-1.5rem)] flex-col items-end">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={t("ask.cardQuestion")}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="pointer-events-auto relative -top-3 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-neutral-950 px-3 py-2 text-xs font-semibold text-white shadow-sm transition-[transform,background-color] duration-200 hover:-translate-y-0.5 hover:bg-neutral-800 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        data-ask-card-question-button
      >
        {open ? <X className="size-3.5" aria-hidden="true" /> : <HelpCircle className="size-3.5" aria-hidden="true" />}
        <span>{t("ask.cardQuestion")}</span>
      </button>
    </div>
  );
}

export function AskCardPicker({
  onClose,
  onSelectCard,
}: {
  onClose: () => void;
  onSelectCard: (card: VocabularyCard) => void;
}) {
  const t = useT();
  const { locale } = useLocale();
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement | null>(null);
  const inventory = useInventoryStore((state) => state.cards);
  const hydrated = useInventoryStore((state) => state.hydrated);
  const cloudEnabled = useInventoryStore((state) => state.cloudEnabled);
  const cloudLoading = useInventoryStore((state) => state.cloudLoading);
  const cloudLoadComplete = useInventoryStore((state) => state.cloudLoadComplete);

  const inventoryCards = useMemo(() => joinInventoryCards(inventory), [inventory]);
  const normalizedQuery = query.trim().toLocaleLowerCase(locale);
  const filteredCards = useMemo(
    () => normalizedQuery
      ? inventoryCards.filter(({ card }) =>
          getSearchableCardText(card, locale).toLocaleLowerCase(locale).includes(normalizedQuery),
        )
      : inventoryCards,
    [inventoryCards, locale, normalizedQuery],
  );
  const loading = !hydrated || cloudLoading || (cloudEnabled && !cloudLoadComplete);

  useEffect(() => {
    searchRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ask-card-picker-title"
      className="absolute inset-0 z-40 flex min-h-0 flex-col bg-[#111111] text-white"
      data-ask-card-picker
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-white/10 bg-black px-4 py-3 sm:px-5">
        <h2 id="ask-card-picker-title" className="min-w-0 flex-1 text-lg font-semibold">
          {t("ask.cardPickerTitle")}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("common.close")}
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </header>

      <div className="shrink-0 p-3 sm:px-5 sm:py-4">
        <label className="relative block">
          <span className="sr-only">{t("common.search")}</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden="true" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("cards.searchPlaceholder")}
            className="w-full rounded-xl border border-neutral-700 bg-neutral-900 py-3 pe-3 ps-10 text-start text-sm text-white outline-none placeholder:text-neutral-400 focus:border-neutral-500"
            data-ask-card-picker-search
          />
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 sm:px-5" data-ask-card-picker-list>
        {loading ? (
          <div className="flex h-full min-h-32 items-center justify-center gap-2 text-sm text-neutral-300" role="status">
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            <span>{t("common.loading")}</span>
          </div>
        ) : filteredCards.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {filteredCards.map(({ card }) => (
              <button
                key={card.sourceKey}
                type="button"
                onClick={() => onSelectCard(card)}
                className="flex min-h-[5.25rem] min-w-0 items-center gap-3 rounded-xl border border-white/10 border-s-4 bg-neutral-900/90 px-3 py-2.5 text-start transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                style={{ borderInlineStartColor: `var(--tier-${card.tier.toLowerCase()})` }}
                data-ask-card-option={card.sourceKey}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-base font-semibold" dir={LANGUAGE_BY_CODE[card.language].dir}>
                    {card.term}
                  </span>
                  <span className="truncate text-sm text-neutral-300" dir={locale === "ar" ? "rtl" : "ltr"}>
                    {getCardTranslation(card, locale)}
                  </span>
                  <span className="truncate text-xs text-neutral-400">
                    {getLanguageDisplayName(card.language, locale)} · {getTierLabel(card.tier, locale)}
                  </span>
                </span>
                <ChevronRight className={cn("size-4 shrink-0 text-neutral-400", locale === "ar" && "rotate-180")} aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : (
          <p className="flex min-h-32 items-center justify-center px-4 text-center text-sm text-neutral-300" role="status">
            {inventoryCards.length === 0 ? t("ask.cardPickerEmpty") : t("ask.cardPickerNoResults")}
          </p>
        )}
      </div>
    </div>
  );
}
