"use client";

import Image from "next/image";
import { Button, buttonClassName } from "@/components/ui/button";
import { SuperWaterText } from "@/components/super-water-text";
import { useAppMessage } from "@/components/app-message-provider";
import { useSubscription } from "@/features/subscriptions/subscription-client";
import { useTwaMode } from "@/features/install-app/use-twa-mode";
import {
  getGooglePlayPricingDetails,
  useGooglePlayPricing,
} from "@/features/subscriptions/use-google-play-pricing";
import {
  formatCurrency,
  getLocalizedPrice,
  useLocalizedPricing,
} from "@/features/subscriptions/components/use-localized-pricing";
import { useLocale, useT } from "@/i18n/locale-provider";
import { canUseSuperWater, formatSuperWaterUppercaseText } from "@/lib/super-water";
import { cn } from "@/lib/utils";
import { trackAnalyticsEvent } from "@/lib/analytics-events";
import { isViteOffline } from "@/lib/vite-offline-runtime";

const RESTRICTION_PLAN_IMAGE = {
  basic: { src: "/subscriptions/plan-premium-v1.webp", width: 1489, height: 496 },
  pro: { src: "/subscriptions/plan-pro-v2.webp", width: 1338, height: 511 },
} as const;

export function SubscriptionDetailsRestrictionCta({
  onOpenChange,
  onPurchaseSuccess,
  requiresPro = false,
  restrictionCode,
}: {
  onOpenChange?: (open: boolean) => void;
  onPurchaseSuccess?: () => void | Promise<void>;
  requiresPro?: boolean;
  restrictionCode: string;
}) {
  const t = useT();
  const { locale } = useLocale();
  const { showMessage } = useAppMessage();
  const { entitlements, isLoading, openSubscriptionDetails } = useSubscription();
  const isTwa = useTwaMode();
  const googlePlayPricing = useGooglePlayPricing();
  const localizedPricing = useLocalizedPricing(null, isTwa);
  const currentPlan = entitlements?.effectivePlan;
  const isPaidUser = currentPlan != null && currentPlan !== "free";
  const plan = requiresPro || currentPlan === "pro" ? "pro" : "basic";
  const isPaidPlanUpgrade = currentPlan === "basic" && plan === "pro";
  const buttonLabel = currentPlan === "pro"
    ? t("pricing.ctaManage")
    : isPaidPlanUpgrade
      ? t("pricing.ctaSubscribe")
      : isPaidUser
        ? t("pricing.ctaManage")
        : t("limit.upgradeButtonFirstMonthFree");
  const planImage = RESTRICTION_PLAN_IMAGE[plan];
  const googlePlayMonthlyPrice = getGooglePlayPricingDetails(googlePlayPricing, plan, "monthly");
  const localizedMonthlyPrice = getLocalizedPrice(localizedPricing, plan, "monthly");
  const monthlyPrice = googlePlayMonthlyPrice
    ? formatCurrency(
        Number.parseFloat(googlePlayMonthlyPrice.price.value),
        googlePlayMonthlyPrice.price.currency,
        locale,
      )
    : localizedMonthlyPrice
      ? formatCurrency(localizedMonthlyPrice.amount, localizedMonthlyPrice.currencyCode, locale)
      : formatCurrency(plan === "pro" ? (isTwa ? 6 : 9) : (isTwa ? 2 : 3), "USD", locale);
  const showFirstMonthFreePrice = !isPaidUser && !isPaidPlanUpgrade;
  const planButtonClass = plan === "pro"
    ? "!bg-[#9333ea] !text-white hover:!bg-[#7e22ce] focus-visible:outline-[#c084fc]"
    : "!bg-[#2563eb] !text-white hover:!bg-[#1d4ed8] focus-visible:outline-[#93c5fd]";

  return (
    <div className="mobile-primary-action-depth mobile-subscription-action-depth subscription-restriction-cta-pulse mt-6 w-full rounded-xl">
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-[-25px] z-0 h-9 w-full overflow-visible"
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
      >
        <path
          d="M12 26H22C29 26 32 16 35 8C36 3 39 0 44 0H56C61 0 64 3 65 8C68 16 71 26 78 26H88C92.42 26 96 29.58 96 34V40H4V34C4 29.58 7.58 26 12 26Z"
          fill="white"
        />
      </svg>
      <Image
        src={planImage.src}
        alt=""
        width={planImage.width}
        height={planImage.height}
        className="pointer-events-none absolute left-1/2 top-[-24px] z-[2] h-6 w-20 -translate-x-1/2 object-contain"
      />
      <Button
        type="button"
        disabled={isLoading && !isViteOffline()}
        data-vite-offline-message="subscription"
        data-tutorial-pricing-link
        data-restriction-subscription-details={`${plan}_monthly`}
        className={buttonClassName(
          "primary",
          "md",
          cn("relative z-10 h-16 w-full justify-center rounded-xl px-3 text-white", planButtonClass),
        )}
        onClick={() => {
          trackAnalyticsEvent("subscription_restriction_details_opened", {
            restriction_code: restrictionCode,
          });
          openSubscriptionDetails(
            {
              plan,
              cycle: "monthly",
              ctaLabel: buttonLabel,
              source: "restriction",
              restrictionCode,
            },
            {
              onPurchaseSuccess: () => {
                showMessage(t("pricing.purchaseSuccessDescription"), "success");
                onOpenChange?.(false);
                if (onPurchaseSuccess) {
                  window.setTimeout(() => {
                    void Promise.resolve(onPurchaseSuccess()).catch((error: unknown) => {
                      console.error("Could not resume the restricted action after purchase:", error);
                    });
                  }, 320);
                }
              },
            },
          );
        }}
      >
        <span className="-space-y-1 flex min-w-0 flex-1 flex-col items-center justify-center text-center leading-tight">
          <span className={cn("text-xl font-bold sm:text-2xl", canUseSuperWater(locale) && "font-super-water")}>
            {formatSuperWaterUppercaseText(locale, t("limit.removeLimits"))}!
          </span>
          <span className="flex min-w-0 flex-wrap items-baseline justify-center gap-x-1 text-center leading-tight">
            <span className="text-base font-semibold sm:text-lg">
              {isLoading ? <SuperWaterText>{t("common.loading")}</SuperWaterText> : formatSuperWaterUppercaseText(locale, buttonLabel)}
              {showFirstMonthFreePrice && !isLoading ? " /" : null}
            </span>
            {showFirstMonthFreePrice && !isLoading ? (
              <span className="whitespace-nowrap text-xs font-medium lowercase sm:text-sm">{monthlyPrice}{t("pricing.perMonth")}</span>
            ) : null}
          </span>
        </span>
      </Button>
    </div>
  );
}
