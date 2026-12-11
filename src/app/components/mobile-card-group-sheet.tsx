"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { ChevronDown, FolderPlus, Loader2 } from "lucide-react";
import { createPortal } from "react-dom";
import { MobileBottomSheetShell } from "@/components/mobile-bottom-sheet-shell";
import { MobileUnownedCardDisplaySheet } from "@/app/components/mobile-unowned-card-display-sheet";
import { TIER_STYLES } from "@/data/tiers";
import { getCardTranslation } from "@/features/cards/card-localization";
import { useInventoryStore } from "@/features/inventory/inventory-store";
import { CARD_GROUPS, CARD_GROUP_IMAGE_PATHS, type CardGroupIcon } from "@/features/cards/card-group-definitions";
import { loadCardGroupsForLanguage, type CardGroupCatalogById } from "@/features/cards/card-group-runtime";
import { formatNumber } from "@/i18n/labels";
import { useLocale, useT } from "@/i18n/locale-provider";
import { canUseSuperWater, formatSuperWaterText } from "@/lib/super-water";
import { cn } from "@/lib/utils";
import { useAppMessage } from "@/components/app-message-provider";
import { dispatchTutorialCardLayerAddAttempted } from "@/features/tutorial/tutorial-card-session";
import { useTutorialCardCloseGuidance } from "@/features/tutorial/use-tutorial-card-close-guidance";
import type { ActiveCardLimitDetails, LanguageCode, LimitErrorCode, VocabularyCard } from "@/types/domain";

interface MobileCardGroupSheetProps {
  open: boolean;
  onClose: () => void;
  language: LanguageCode;
  onSubscriptionLimitReached?: (errorCode: LimitErrorCode, details?: ActiveCardLimitDetails) => void;
  initialExpandedGroup?: string | null;
}

export function MobileCardGroupSheet({
  open,
  onClose,
  language,
  onSubscriptionLimitReached,
  initialExpandedGroup,
}: MobileCardGroupSheetProps) {
  const { locale } = useLocale();
  const t = useT();
  const showTutorialClosePointer = useTutorialCardCloseGuidance("card-groups");
  const { showMessage } = useAppMessage();
  const usesSuperWater = canUseSuperWater(locale);
  const displayText = (text: string) => formatSuperWaterText(locale, text);
  const cards = useInventoryStore((state) => state.cards);
  const addCards = useInventoryStore((state) => state.addCards);
  const [addingGroupId, setAddingGroupId] = useState<CardGroupIcon | null>(null);
  const [addingCardId, setAddingCardId] = useState<string | null>(null);
  const [expandedGroupId, setExpandedGroupId] = useState<CardGroupIcon | null>(null);
  const [addedCounts, setAddedCounts] = useState<Partial<Record<CardGroupIcon, number>>>({});
  const [selectedCard, setSelectedCard] = useState<VocabularyCard | null>(null);
  const [selectedCardSourceRect, setSelectedCardSourceRect] = useState<DOMRect | null>(null);
  const [confirmationClosing, setConfirmationClosing] = useState(false);
  const confirmationCloseTimerRef = useRef<number | null>(null);
  const [pendingGroup, setPendingGroup] = useState<{
    groupId: CardGroupIcon;
    cardIds: string[];
    sourceRect: DOMRect | null;
  } | null>(null);
  const [groupCatalog, setGroupCatalog] = useState<{ language: LanguageCode; groups: CardGroupCatalogById } | null>(null);
  const [groupCatalogError, setGroupCatalogError] = useState(false);

  useEffect(() => {
    if (!open || groupCatalog?.language === language) return;

    let active = true;
    setGroupCatalogError(false);
    void loadCardGroupsForLanguage(language).then((loadedGroups) => {
      if (active) setGroupCatalog({ language, groups: loadedGroups });
    }).catch(() => {
      if (active) setGroupCatalogError(true);
    });
    return () => { active = false; };
  }, [groupCatalog?.language, language, open]);

  useEffect(() => {
    if (!open) return;
    const nextGroup = typeof initialExpandedGroup === "string"
      && CARD_GROUPS.some((group) => group.id === initialExpandedGroup)
      ? initialExpandedGroup as CardGroupIcon
      : null;
    const frame = window.requestAnimationFrame(() => setExpandedGroupId(nextGroup));
    return () => window.cancelAnimationFrame(frame);
  }, [initialExpandedGroup, open]);

  const inventoryIds = useMemo(() => new Set(cards.map((card) => card.cardId)), [cards]);
  const currentGroupCatalog = groupCatalog?.language === language ? groupCatalog.groups : null;
  const groups = useMemo(
    () => CARD_GROUPS.map((definition) => {
      const groupCards = currentGroupCatalog?.[definition.id] ?? [];
      const newCards = groupCards.filter((card) => !inventoryIds.has(card.id) && !inventoryIds.has(card.sourceKey));

      return {
        definition,
        groupCards,
        total: groupCards.length,
        owned: groupCards.length - newCards.length,
        newCards,
      };
    }).filter((item) => item.total > 0),
    [currentGroupCatalog, inventoryIds],
  );

  async function handleAddGroup(groupId: CardGroupIcon, cardIds: string[]) {
    if (addingGroupId !== null || addingCardId !== null || cardIds.length === 0) return;

    setAddingGroupId(groupId);

    try {
      const result = await addCards(cardIds);

      if (!result.ok) {
        showMessage(t("cards.groups.error"), "error");
        return;
      }

      if (result.addedCardIds.length > 0) {
        setAddedCounts((current) => ({ ...current, [groupId]: result.addedCardIds.length }));
      }

      if (result.limitReached) {
        onSubscriptionLimitReached?.("free_active_card_limit", {
          addedCount: result.addedCardIds.length,
          skippedCount: result.remainingCardIds.length,
        });
      }
    } catch {
      showMessage(t("cards.groups.error"), "error");
    } finally {
      setAddingGroupId(null);
    }
  }

  function requestAddGroup(groupId: CardGroupIcon, cardIds: string[], sourceRect: DOMRect | null = null) {
    if (addingGroupId !== null || addingCardId !== null || cardIds.length === 0) return;

    setConfirmationClosing(false);
    setPendingGroup({ groupId, cardIds, sourceRect });
  }

  function closeConfirmation(afterClose?: () => void) {
    if (!pendingGroup || confirmationClosing) return;

    setConfirmationClosing(true);
    confirmationCloseTimerRef.current = window.setTimeout(() => {
      setPendingGroup(null);
      setConfirmationClosing(false);
      confirmationCloseTimerRef.current = null;
      afterClose?.();
    }, 860);
  }

  function handleClose() {
    if (confirmationCloseTimerRef.current !== null) {
      window.clearTimeout(confirmationCloseTimerRef.current);
      confirmationCloseTimerRef.current = null;
    }
    setPendingGroup(null);
    setConfirmationClosing(false);
    onClose();
  }

  async function handleAddCard(groupId: CardGroupIcon, cardId: string) {
    if (addingGroupId !== null || addingCardId !== null) return;

    dispatchTutorialCardLayerAddAttempted({ layer: "card-groups", count: 1 });
    setAddingCardId(cardId);

    try {
      const result = await addCards([cardId]);

      if (!result.ok) {
        showMessage(t("cards.groups.error"), "error");
        return;
      }

      if (result.limitReached) {
        onSubscriptionLimitReached?.("free_active_card_limit");
      }
    } catch {
      showMessage(t("cards.groups.error"), "error");
    } finally {
      setAddingCardId(null);
    }
  }

  const confirmationDialog = open && pendingGroup && typeof document !== "undefined"
    ? createPortal(
        <div className={cn(
          "card-group-confirm-overlay fixed inset-0 z-[100] flex items-center justify-center bg-black/80 px-5 py-6",
          confirmationClosing && "card-group-confirm-overlay--closing",
          usesSuperWater && "font-super-water",
        )}
        style={{
          transformOrigin: pendingGroup.sourceRect
            ? `${pendingGroup.sourceRect.left + pendingGroup.sourceRect.width / 2}px ${pendingGroup.sourceRect.top + pendingGroup.sourceRect.height / 2}px`
            : `${window.innerWidth / 2}px ${window.innerHeight / 2}px`,
        }}
        data-tutorial-layer="card-groups">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="card-group-confirm-title"
            className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#131313] p-5 text-white shadow-sm"
          >
            <h3
              id="card-group-confirm-title"
              className="card-group-confirm-overlay__item text-center text-lg font-semibold leading-snug"
              style={{ animationDelay: "520ms" }}
            >
              {displayText(t("cards.groups.confirmMessage", {
                count: formatNumber(locale, pendingGroup.cardIds.length),
              }))}
            </h3>
            <div
              className="card-group-confirm-overlay__item mt-5 grid grid-cols-2 gap-2"
              style={{ animationDelay: "590ms" }}
            >
              <button
                type="button"
                disabled={confirmationClosing}
                onClick={() => closeConfirmation()}
                className="rounded-lg bg-red-600 px-3 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
              >
                {displayText(t("cards.groups.confirmCancel"))}
              </button>
              <button
                type="button"
                disabled={confirmationClosing}
                onClick={() => {
                  const group = pendingGroup;
                  if (!group) return;
                  dispatchTutorialCardLayerAddAttempted({ layer: "card-groups", count: group.cardIds.length });
                  closeConfirmation(() => {
                    void handleAddGroup(group.groupId, group.cardIds);
                  });
                }}
                className="rounded-lg bg-blue-600 px-3 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
              >
                {displayText(t("cards.groups.confirmAdd"))}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;

  const cardDisplay = typeof document !== "undefined"
    ? createPortal(
        <MobileUnownedCardDisplaySheet
          card={selectedCard}
          isOpen={selectedCard !== null}
          sourceRect={selectedCardSourceRect}
          onClose={() => setSelectedCard(null)}
          positionClassName="-translate-y-6"
          tutorialLayer="card-groups"
        />,
        document.body,
      )
    : null;

  return (
    <>
      <MobileBottomSheetShell
        open={open}
        onClose={handleClose}
        title={t("cards.groups.title")}
        panelLabel={t("cards.groups.title")}
        tutorialLayer="card-groups"
        showTutorialClosePointer={showTutorialClosePointer}
        tone="lime"
        visual={<FolderPlus className="size-[3.25rem] stroke-[2.5] text-lime-950" aria-hidden="true" />}
        contentClassName={cn(
          "overflow-y-auto overscroll-contain px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3",
          usesSuperWater && "font-super-water",
        )}
      >
        <div className="mb-4 rounded-2xl bg-black/10 px-4 py-3 text-center text-sm font-medium text-lime-950/85">
          {displayText(t("cards.groups.description"))}
        </div>

        {currentGroupCatalog ? <div className="space-y-3">
          {groups.map(({ definition, groupCards, total, owned, newCards }) => {
          const isAdding = addingGroupId === definition.id;
          const isComplete = newCards.length === 0;
          const addedCount = addedCounts[definition.id];

            return (
              <article
                key={definition.id}
                className="rounded-2xl border border-lime-950/15 bg-[#131313] p-3 transition-colors duration-300"
              >
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setExpandedGroupId((current) => current === definition.id ? null : definition.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left transition-transform duration-300 active:scale-[0.99]"
                  aria-expanded={expandedGroupId === definition.id}
                  aria-controls={`mobile-card-group-${definition.id}`}
                >
                  <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-2xl">
                    <Image
                      src={CARD_GROUP_IMAGE_PATHS[definition.id]}
                      alt=""
                      width={64}
                      height={64}
                      className="size-12 object-contain"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      role="heading"
                      aria-level={3}
                      className={cn(
                        "block text-base font-semibold leading-tight text-white",
                        usesSuperWater ? "font-super-water" : "font-display",
                      )}
                    >
                      {displayText(t(definition.labelKey))}
                    </span>
                    <span className="mt-1 block truncate text-xs text-lime-200/75">
                      {displayText(t("cards.groups.groupDescription", { group: t(definition.labelKey) }))}
                    </span>
                    <span className="mt-1 block text-xs text-lime-200/75">
                      {displayText(t("cards.groups.progress", {
                        owned: formatNumber(locale, owned),
                        total: formatNumber(locale, total),
                      }))}
                    </span>
                  </span>
                  <ChevronDown className={cn("size-5 shrink-0 text-lime-300/80 transition-transform duration-300", expandedGroupId === definition.id && "rotate-180")} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={(event) => requestAddGroup(definition.id, newCards.map((card) => card.sourceKey), event.currentTarget.getBoundingClientRect())}
                  disabled={isAdding || isComplete || addingGroupId !== null || addingCardId !== null}
                  className={cn(
                    "min-h-11 min-w-[6.5rem] shrink-0 rounded-full bg-lime-400 px-4 py-2.5 text-sm font-semibold text-black transition-all duration-300 hover:bg-lime-300 hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-55",
                    usesSuperWater && "font-super-water",
                    isAdding && "animate-pulse",
                  )}
                  aria-label={`${t(definition.labelKey)} ${t(isAdding ? "cards.groups.adding" : isComplete ? "cards.groups.inDeck" : "cards.groups.add")}`}
                >
                  {isAdding
                    ? displayText(t("cards.groups.adding"))
                    : isComplete
                      ? displayText(t("cards.groups.inDeck"))
                    : displayText(t("cards.groups.add"))}
                </button>
              </div>

              {expandedGroupId === definition.id ? (
                <div id={`mobile-card-group-${definition.id}`} className="mt-3 space-y-2 border-t border-lime-950/15 pt-3">
                  {groupCards.map((card) => {
                    const isOwned = inventoryIds.has(card.id) || inventoryIds.has(card.sourceKey);
                    const isAddingCard = addingCardId === card.sourceKey;
                    const tierStyle = TIER_STYLES[card.tier];

                    return (
                      <div
                        key={card.id}
                        role="button"
                        tabIndex={0}
                        onClick={(event) => {
                          setSelectedCardSourceRect(event.currentTarget.getBoundingClientRect());
                          setSelectedCard(card);
                        }}
                        onKeyDown={(event) => {
                          if ((event.target as HTMLElement).closest("button")) return;
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedCardSourceRect(event.currentTarget.getBoundingClientRect());
                            setSelectedCard(card);
                          }
                        }}
                        aria-label={card.term}
                        className={cn("flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-white transition-transform duration-200 hover:scale-[1.01]", tierStyle.accent)}
                      >
                        <span className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white", tierStyle.softAccent)}>
                          {card.tier}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-black">{displayText(card.term)}</p>
                          <p className="truncate text-xs text-black/70">{displayText(getCardTranslation(card, locale))}</p>
                        </div>
                        {isOwned ? (
                          <Image
                            src="/card-icons/card-in-deck-tick.webp"
                            alt={t("cards.groups.inDeck")}
                            width={32}
                            height={32}
                            className="size-8 shrink-0 object-contain"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              void handleAddCard(definition.id, card.sourceKey);
                            }}
                            disabled={isAddingCard || addingCardId !== null || addingGroupId !== null}
                            className={cn(
                              "min-w-[5.5rem] shrink-0 rounded-lg px-2 py-2 text-[10px] font-semibold leading-tight transition-transform duration-200 hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-55",
                              "bg-background-card text-foreground",
                              usesSuperWater && "font-super-water",
                              isAddingCard && "animate-pulse",
                            )}
                            aria-label={`${card.term} ${t(isAddingCard ? "cards.groups.adding" : "cards.addToDeck")}`}
                          >
                            {isAddingCard ? displayText(t("cards.groups.adding")) : displayText(t("cards.addToDeck"))}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {addedCount ? (
                <p className="mt-2 pl-[3.75rem] text-xs font-semibold text-lime-200">
                  {displayText(t("cards.groups.added", { count: formatNumber(locale, addedCount) }))}
                </p>
              ) : null}
            </article>
            );
          })}
        </div> : groupCatalogError ? (
          <p role="alert" className="rounded-2xl bg-black/10 px-4 py-6 text-center text-sm font-medium text-lime-950/85">
            {displayText(t("cards.groups.error"))}
          </p>
        ) : (
          <div role="status" aria-label={t("common.loading")} className="flex min-h-28 items-center justify-center text-lime-950">
            <Loader2 className="size-8 animate-spin" aria-hidden="true" />
          </div>
        )}
      </MobileBottomSheetShell>
      {confirmationDialog}
      {cardDisplay}
    </>
  );
}
