"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { X } from "lucide-react";
import { Button, buttonClassName } from "@/components/ui/button";
import { SuperWaterText } from "@/components/super-water-text";
import { useAppMessage } from "@/components/app-message-provider";
import {
  SUBSCRIPTION_DETAILS_EXIT_DURATION_MS,
  SubscriptionDetailsFrameAnimation,
  useSubscriptionDetailsScrollSlotRefs,
} from "@/features/subscriptions/components/subscription-details-animation";
import { getGooglePlayErrorMessage, isGooglePlayPurchaseCancellation } from "@/features/subscriptions/google-play-errors";
import { GOOGLE_PLAY_SUBSCRIPTIONS_URL } from "@/features/subscriptions/google-play-links";
import { SubscriptionPerksList } from "@/features/subscriptions/components/subscription-perks-list";
import {
  getGooglePlayPricingDetails,
  getGooglePlaySku,
  type BillingCycle,
  type GooglePlayPricingStatus,
} from "@/features/subscriptions/use-google-play-pricing";
import {
  formatCurrency,
  getLocalizedPrice,
  useLocalizedPricing,
  type LocalizedPricingStatus,
} from "@/features/subscriptions/components/use-localized-pricing";
import { useLocale, useT } from "@/i18n/locale-provider";
import { TWA_PACKAGE_NAME } from "@/features/install-app/twa-mode";
import { canUseSuperWater, formatSuperWaterText, formatSuperWaterUppercaseText } from "@/lib/super-water";
import { cn } from "@/lib/utils";
import type { AuthShellUser } from "@/features/auth/auth-types";
import type { LocaleCode, SubscriptionPlan } from "@/types/domain";
import type { AnalyticsPurchaseSource } from "@/lib/analytics-events";

export type SubscriptionDetailsSelection = {
  plan: Exclude<SubscriptionPlan, "free">;
  cycle: BillingCycle;
  ctaLabel?: string;
  source?: AnalyticsPurchaseSource;
  restrictionCode?: string;
};

export interface GlobalSubscriptionDetailsOverlayProps {
  selection: SubscriptionDetailsSelection;
  user: AuthShellUser | null;
  currentPlan: SubscriptionPlan | null;
  isTwa: boolean;
  currencyCode: string | null;
  googlePlayPricing: GooglePlayPricingStatus;
  purchase: (
    sku: string,
    context?: { source?: AnalyticsPurchaseSource; restrictionCode?: string },
  ) => Promise<unknown>;
  purchaseLoading: boolean;
  purchaseSupported: boolean;
  onClose: () => void;
  onPurchaseSuccess?: () => void | Promise<void>;
}

const PLAN_COLOR: Record<Exclude<SubscriptionPlan, "free">, string> = {
  basic: "#2563eb",
  pro: "#9333ea",
};

const PLAN_BUTTON_IMAGE: Record<Exclude<SubscriptionPlan, "free">, { src: string; width: number; height: number }> = {
  basic: { src: "/subscriptions/plan-premium-v1.webp", width: 1489, height: 496 },
  pro: { src: "/subscriptions/plan-pro-v2.webp", width: 1338, height: 511 },
};

export function GlobalSubscriptionDetailsOverlay({
  selection,
  user,
  currentPlan,
  isTwa,
  currencyCode,
  googlePlayPricing,
  purchase,
  purchaseLoading,
  purchaseSupported,
  onClose,
  onPurchaseSuccess,
}: GlobalSubscriptionDetailsOverlayProps) {
  const t = useT();
  const { locale } = useLocale();
  const { showMessage } = useAppMessage();
  const localizedPricing = useLocalizedPricing(currencyCode, isTwa);
  const [isClosing, setIsClosing] = useState(false);
  const isClosingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const [isIntroComplete, setIsIntroComplete] = useState(false);
  const { shellRef, scrollSlotRef } = useSubscriptionDetailsScrollSlotRefs();
  const planColor = PLAN_COLOR[selection.plan];
  const planImage = PLAN_BUTTON_IMAGE[selection.plan];
  const price = getPlanPrice({
    plan: selection.plan,
    cycle: selection.cycle,
    localizedPricing,
    googlePlayPricing,
    locale,
    isTwa,
  });
  const ctaLabel = selection.ctaLabel ?? t("pricing.ctaSubscribe");
  const period = selection.cycle === "yearly" ? t("pricing.perYear") : t("pricing.perMonth");
  const usesSuperWater = canUseSuperWater(locale);

  const handleClose = useCallback((purchased = false) => {
    if (isClosingRef.current || (purchaseLoading && !purchased)) return;
    isClosingRef.current = true;
    setIsClosing(true);

    if (purchased) {
      try {
        const pendingSuccess = onPurchaseSuccess?.();
        if (pendingSuccess && typeof (pendingSuccess as Promise<void>).catch === "function") {
          void (pendingSuccess as Promise<void>).catch((error: unknown) => {
            console.error("Could not finish post-purchase restriction cleanup:", error);
          });
        }
      } catch (error) {
        console.error("Could not finish post-purchase restriction cleanup:", error);
      }

      if (!onPurchaseSuccess) {
        showMessage(t("pricing.purchaseSuccessDescription"), "success");
      }
    }

    closeTimerRef.current = window.setTimeout(onClose, SUBSCRIPTION_DETAILS_EXIT_DURATION_MS);
  }, [onClose, onPurchaseSuccess, purchaseLoading, showMessage, t]);

  const handleIntroComplete = useCallback(() => setIsIntroComplete(true), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, [handleClose]);

  const handlePurchase = async () => {
    if (currentPlan && currentPlan !== "free") {
      window.open(GOOGLE_PLAY_SUBSCRIPTIONS_URL, "_blank", "noopener,noreferrer");
      return;
    }

    try {
      await purchase(getGooglePlaySku(selection.plan, selection.cycle), {
        source: selection.source,
        restrictionCode: selection.restrictionCode,
      });
      handleClose(true);
    } catch (error) {
      if (isGooglePlayPurchaseCancellation(error)) return;
      console.error("Google Play purchase failed:", error);
      showMessage(
        getGooglePlayErrorMessage(
          error,
          t("pricing.error.checkoutFailed"),
          t("pricing.error.clientAppUnavailable"),
        ),
        "error",
      );
    }
  };

  const content = (
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="pricing-subscription-details-title"
      data-pricing-subscription-details
      data-tutorial-subscription-overlay
      aria-hidden={isClosing}
      className={cn(
        "subscription-details-overlay fixed inset-0 z-[10001] isolate overflow-hidden overscroll-none text-white",
        isClosing && "pointer-events-none",
        isClosing && "subscription-details-overlay--closing",
      )}
    >
      <SubscriptionDetailsFrameAnimation isClosing={isClosing} onComplete={handleIntroComplete} plan={selection.plan} />

      <button
        type="button"
        disabled={purchaseLoading}
        onClick={() => handleClose()}
        className={cn(
          "subscription-details-intro-item absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-30 inline-flex size-11 items-center justify-center rounded-full bg-transparent text-white transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95",
          isIntroComplete ? "subscription-details-intro-item--enter" : "subscription-details-intro-item--pending",
        )}
        style={{ animationDelay: "470ms", color: planColor }}
        aria-label={t("common.close")}
      >
        <X className="size-8" strokeWidth={2.5} aria-hidden="true" />
      </button>

      <div ref={shellRef} className="subscription-details-shell relative z-10 mx-auto flex h-full w-full max-w-2xl flex-col items-center overflow-hidden px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(4.75rem,calc(env(safe-area-inset-top)+3.5rem))]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-0 z-20 size-[52rem] -translate-x-1/2 -translate-y-[73%]"
        >
          <div
            className={cn(
              "subscription-details-intro-item subscription-details-intro-item--circle-core absolute inset-0 rounded-full bg-white",
              isIntroComplete ? "subscription-details-intro-item--enter" : "subscription-details-intro-item--pending",
            )}
            style={{ animationDelay: "0ms" }}
          />
        </div>

        <div
          data-subscription-details-fixed-header
          className="relative z-30 mx-auto flex w-full flex-none flex-col items-center"
        >
          <h2 id="pricing-subscription-details-title" className="sr-only">
            {formatSuperWaterText(locale, t(`pricing.${selection.plan}`))}
          </h2>

          <div className="mx-auto flex w-full flex-none -translate-y-6 flex-col items-center">
            <div
              className={cn("subscription-details-intro-item", isIntroComplete ? "subscription-details-intro-item--enter" : "subscription-details-intro-item--pending")}
              style={{ animationDelay: "530ms" }}
            >
              <Image
                src={planImage.src}
                alt=""
                width={planImage.width}
                height={planImage.height}
                priority
                sizes={selection.plan === "basic" ? "20rem" : "16rem"}
                className={cn(
                  "flex-none object-contain",
                  selection.plan === "basic" ? "h-32 w-full max-w-80" : "h-24 w-64",
                )}
              />
            </div>
            <p
              className={cn(
                "subscription-details-intro-item mt-0 flex items-baseline justify-center gap-2 text-center font-display text-4xl font-semibold leading-none sm:text-5xl",
                usesSuperWater && "font-super-water",
                isIntroComplete ? "subscription-details-intro-item--enter" : "subscription-details-intro-item--pending",
              )}
              style={{ animationDelay: "590ms", color: planColor }}
            >
              <span>{price ?? "—"}</span>
              {price ? <span className="text-xl font-semibold sm:text-2xl">{period}</span> : null}
            </p>
          </div>
        </div>

        <div ref={scrollSlotRef} className="relative z-10 flex min-h-0 w-full flex-1">
          <div
            data-subscription-details-scroll
            tabIndex={0}
            className="absolute inset-x-0 bottom-0 z-10 flex min-h-0 flex-col items-center overflow-y-auto overscroll-contain pb-6 focus-visible:outline-none"
            style={{
              top: "var(--subscription-details-scroll-offset, 0px)",
              paddingTop: "var(--subscription-details-scroll-origin, 0px)",
            }}
          >
            <p
              className={cn(
                "subscription-details-intro-item mt-2 mb-0 w-full max-w-xl translate-y-[10px] px-4 text-center font-display text-2xl font-semibold leading-tight text-white sm:text-3xl",
                usesSuperWater && "font-super-water",
                isIntroComplete ? "subscription-details-intro-item--enter" : "subscription-details-intro-item--pending",
              )}
              style={{ animationDelay: "630ms" }}
            >
              {formatSuperWaterText(locale, t(selection.plan === "pro" ? "pricing.subscriptionDetailsTaglinePro" : "pricing.subscriptionDetailsTagline"))}
            </p>

            <SubscriptionPerksList
              plan={selection.plan}
              locale={locale}
              introVisible={isIntroComplete}
              className="mt-6"
            />
          </div>
        </div>

        <div
          data-subscription-details-fixed-cta
          className={cn(
            "subscription-details-intro-item subscription-details-intro-item--cta relative z-30 mt-4 w-full max-w-xl shrink-0 translate-y-[3px]",
            isIntroComplete ? "subscription-details-intro-item--enter" : "subscription-details-intro-item--pending",
          )}
          style={{ animationDelay: "1090ms" }}
        >
          {!user ? (
            <Link
              href={`/register?next=${encodeURIComponent("/pricing")}`}
              onClick={() => handleClose()}
              className={buttonClassName("primary", "lg", "flex h-16 w-full items-center justify-center rounded-full border-0 !bg-white !text-2xl hover:brightness-95")}
              style={{ color: planColor }}
            >
              <span className={cn("relative z-10", usesSuperWater && "font-super-water")}>{formatPricingCtaText(locale, ctaLabel)}</span>
            </Link>
          ) : isTwa ? (
            <Button
              type="button"
              disabled={purchaseLoading || !purchaseSupported || isClosing}
              data-vite-offline-message="subscription"
              className={cn("relative isolate h-16 w-full overflow-hidden rounded-full border-0 !bg-white !text-2xl hover:brightness-105", usesSuperWater && "font-super-water")}
              onClick={() => void handlePurchase()}
            >
              <span className="relative z-10" style={{ color: planColor }}>
                {purchaseLoading
                  ? <SuperWaterText>{t("common.loading")}</SuperWaterText>
                  : formatPricingCtaText(locale, currentPlan && currentPlan !== "free" ? t("pricing.ctaManage") : ctaLabel)}
              </span>
            </Button>
          ) : (
            <a
              href={currentPlan && currentPlan !== "free" ? GOOGLE_PLAY_SUBSCRIPTIONS_URL : `https://play.google.com/store/apps/details?id=${encodeURIComponent(TWA_PACKAGE_NAME)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClassName("primary", "lg", "flex h-16 w-full items-center justify-center rounded-full border-0 !bg-white !text-2xl hover:brightness-95")}
              style={{ color: planColor }}
            >
              <span className={cn("relative z-10", usesSuperWater && "font-super-water")}>
                {formatPricingCtaText(locale, currentPlan && currentPlan !== "free" ? t("pricing.ctaManage") : ctaLabel)}
              </span>
            </a>
          )}
        </div>
      </div>
    </section>
  );

  return typeof document === "undefined" ? null : createPortal(content, document.body);
}

function getPlanPrice({
  plan,
  cycle,
  localizedPricing,
  googlePlayPricing,
  locale,
  isTwa,
}: {
  plan: Exclude<SubscriptionPlan, "free">;
  cycle: BillingCycle;
  localizedPricing: LocalizedPricingStatus;
  googlePlayPricing: GooglePlayPricingStatus;
  locale: string;
  isTwa: boolean;
}) {
  const playPrice = getGooglePlayPricingDetails(googlePlayPricing, plan, cycle);
  if (playPrice) {
    const amount = Number.parseFloat(playPrice.price.value);
    return formatCurrency(amount, playPrice.price.currency, locale);
  }

  const localized = getLocalizedPrice(localizedPricing, plan, cycle);
  if (localized) return formatCurrency(localized.amount, localized.currencyCode, locale);

  const usdPrice = isTwa
    ? plan === "basic" ? (cycle === "yearly" ? 20 : 2) : (cycle === "yearly" ? 60 : 6)
    : plan === "basic" ? (cycle === "yearly" ? 30 : 3) : (cycle === "yearly" ? 90 : 9);
  return `$${usdPrice}`;
}

function formatPricingCtaText(locale: LocaleCode, text: string) {
  return canUseSuperWater(locale) ? formatSuperWaterUppercaseText(locale, text) : text;
}
