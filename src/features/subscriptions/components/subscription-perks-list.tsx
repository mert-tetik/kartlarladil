"use client";

import { useId, useState } from "react";
import Image from "next/image";
import { Check, ChevronDown, Minus } from "lucide-react";
import { useT } from "@/i18n/locale-provider";
import { PLAN_LIMITS } from "@/features/subscriptions/subscription-limits";
import { cn } from "@/lib/utils";
import type { LocaleCode, SubscriptionPlan } from "@/types/domain";

const INITIAL_PERK_COUNT = 3;

type PaidPlan = Exclude<SubscriptionPlan, "free">;

type Perk = {
  key: string;
  text: string;
  included: Record<SubscriptionPlan, boolean>;
  values?: Partial<Record<SubscriptionPlan, string>>;
};

export function SubscriptionPerksList({
  plan,
  locale,
  introVisible,
  className,
}: {
  plan: PaidPlan;
  locale: LocaleCode;
  introVisible: boolean;
  className?: string;
}) {
  const t = useT();
  const listId = useId();
  const [isExpanded, setIsExpanded] = useState(false);

  const perks: Perk[] = [
    {
      key: "essential-learning",
      text: t("pricing.featureEssentialLearning"),
      included: { free: true, basic: true, pro: true },
    },
    {
      key: "new-cards",
      text: t("pricing.featureCards"),
      included: { free: false, basic: true, pro: true },
    },
    {
      key: "learned-cards",
      text: t("pricing.featureLearned"),
      included: { free: false, basic: true, pro: true },
    },
    {
      key: "learned-review",
      text: t("pricing.featureLearnedReview"),
      included: { free: false, basic: true, pro: true },
    },
    {
      key: "custom-themes",
      text: t("pricing.featureThemes"),
      included: { free: false, basic: true, pro: true },
    },
    {
      key: "games",
      text: t("pricing.featureGames"),
      included: { free: false, basic: true, pro: true },
    },
    {
      key: "ai-daily-messages",
      text: t("pricing.perkAiMessagesPerDay"),
      included: { free: true, basic: true, pro: true },
      values: {
        free: formatPlanLimit(PLAN_LIMITS.free.aiDailyMessages, locale),
        basic: formatPlanLimit(PLAN_LIMITS.basic.aiDailyMessages, locale),
        pro: formatPlanLimit(PLAN_LIMITS.pro.aiDailyMessages, locale),
      },
    },
    {
      key: "ai-monthly-messages",
      text: t("pricing.perkAiMessagesPerMonth"),
      included: { free: true, basic: true, pro: true },
      values: {
        free: formatPlanLimit(PLAN_LIMITS.free.aiMonthlyMessages, locale),
        basic: formatPlanLimit(PLAN_LIMITS.basic.aiMonthlyMessages, locale),
        pro: formatPlanLimit(PLAN_LIMITS.pro.aiMonthlyMessages, locale),
      },
    },
    {
      key: "ai-scenarios",
      text: t("pricing.featureAiScenarios"),
      included: { free: false, basic: true, pro: true },
    },
    {
      key: "unlimited-ai-practice",
      text: t("pricing.featureUnlimitedAiPractice"),
      included: { free: false, basic: false, pro: true },
    },
    {
      key: "unlimited-text-translation",
      text: t("pricing.featureUnlimitedTextTranslation"),
      included: { free: false, basic: false, pro: true },
    },
  ];

  const visiblePerks = isExpanded ? perks : perks.slice(0, INITIAL_PERK_COUNT);

  return (
    <div
      data-subscription-perks-panel
      className={cn("relative isolate w-full max-w-xl flex-none overflow-hidden rounded-3xl px-1 pb-2 pt-3", className)}
    >
      <div
        aria-hidden="true"
        data-subscription-perks-background
        className={cn(
          "subscription-details-intro-item pointer-events-none absolute inset-0 z-0 rounded-3xl bg-[#131313]",
          introVisible ? "subscription-details-intro-item--enter" : "subscription-details-intro-item--pending",
        )}
        style={{ animationDelay: "620ms", backgroundColor: "#131313" }}
      />

      <div className="relative z-10">
        <div
          aria-hidden="true"
          className={cn(
            "subscription-details-intro-item mb-1 grid grid-cols-[minmax(0,1fr)_3rem_4rem] items-center gap-x-2 px-4",
            introVisible ? "subscription-details-intro-item--enter" : "subscription-details-intro-item--pending",
          )}
          style={{ animationDelay: "620ms" }}
        >
          <span />
          <span className="text-center text-xs font-semibold uppercase text-white/65">Free</span>
          <Image
            data-subscription-plan-art={plan}
            src={PLAN_ART[plan].src}
            alt={t(`pricing.${plan}`)}
            width={PLAN_ART[plan].width}
            height={PLAN_ART[plan].height}
            sizes="64px"
            className="mx-auto h-6 w-16 object-contain"
          />
        </div>

        <ul
          id={listId}
          aria-label={`Free / ${t(`pricing.${plan}`)}`}
          className="flex w-full flex-col"
        >
          {visiblePerks.map((perk, index) => (
            <SubscriptionPerkRow
              key={perk.key}
              perk={perk}
              plan={plan}
              introVisible={introVisible}
              introDelay={introVisible && index >= INITIAL_PERK_COUNT ? 0 : 650 + index * 60}
              index={index + 1}
            />
          ))}
        </ul>

        <button
          type="button"
          aria-controls={listId}
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((expanded) => !expanded)}
          className={cn(
            "subscription-details-intro-item mt-3 inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-md py-3 text-center text-lg font-semibold transition-colors hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2",
            introVisible ? "subscription-details-intro-item--enter" : "subscription-details-intro-item--pending",
          )}
          style={{ animationDelay: "1090ms", color: PLAN_COLOR[plan], outlineColor: PLAN_COLOR[plan] }}
        >
          <ChevronDown className={cn("size-6 transition-transform duration-300", isExpanded && "rotate-180")} strokeWidth={2.75} aria-hidden="true" />
          {isExpanded ? t("pricing.showFewerPerks") : t("pricing.showMorePerks")}
        </button>
      </div>
    </div>
  );
}

function SubscriptionPerkRow({
  perk,
  plan,
  introVisible,
  introDelay,
  index,
}: {
  perk: Perk;
  plan: PaidPlan;
  introVisible: boolean;
  introDelay: number;
  index: number;
}) {
  const t = useT();

  return (
    <li
      data-pricing-details-feature={index}
      data-pricing-perk={perk.key}
      data-free-included={perk.included.free}
      data-selected-plan-included={perk.included[plan]}
      className={cn(
        "subscription-details-feature subscription-details-intro-item grid min-h-12 grid-cols-[minmax(0,1fr)_3rem_4rem] items-center gap-x-2 px-4 py-2 text-left",
        introVisible ? "subscription-details-intro-item--enter" : "subscription-details-intro-item--pending",
      )}
      style={{ animationDelay: `${introDelay}ms`, borderBottomColor: "#000" }}
    >
      <span className="flex min-w-0 items-center gap-3 text-base font-medium leading-tight text-white sm:text-lg">
        <Image
          src={`/subscription-perks/${perk.key}-v2.webp`}
          alt=""
          aria-hidden="true"
          width={32}
          height={32}
          className="size-8 shrink-0 object-contain"
        />
        <span className="min-w-0 font-sans">{perk.text}</span>
      </span>
      <PerkStatus
        included={perk.included.free}
        value={perk.values?.free}
        planLabel={t("pricing.free")}
        includedLabel={t("pricing.perkIncluded")}
        unavailableLabel={t("pricing.perkNotIncluded")}
        color="#8b8b8b"
      />
      <PerkStatus
        included={perk.included[plan]}
        value={perk.values?.[plan]}
        planLabel={t(`pricing.${plan}`)}
        includedLabel={t("pricing.perkIncluded")}
        unavailableLabel={t("pricing.perkNotIncluded")}
        color={PLAN_COLOR[plan]}
      />
    </li>
  );
}

function PerkStatus({
  included,
  value,
  planLabel,
  includedLabel,
  unavailableLabel,
  color,
}: {
  included: boolean;
  value?: string;
  planLabel: string;
  includedLabel: string;
  unavailableLabel: string;
  color: string;
}) {
  return (
    <span className="flex min-w-0 flex-col items-center justify-center" role="img" aria-label={`${planLabel}: ${included ? includedLabel : unavailableLabel}${value ? `, ${value}` : ""}`}>
      <span className={cn("inline-flex size-8 items-center justify-center rounded-full", !included && "text-white/55")} style={included ? { backgroundColor: color } : undefined}>
        {included
          ? <Check className="size-5 text-white" strokeWidth={3} aria-hidden="true" />
          : <Minus className="size-5" strokeWidth={2.5} aria-hidden="true" />}
      </span>
      {value ? <span aria-hidden="true" className="mt-1 max-w-full truncate text-xs font-medium leading-none text-white/80">{value}</span> : null}
    </span>
  );
}

function formatPlanLimit(value: number | null | undefined, locale: LocaleCode) {
  return value == null ? "∞" : new Intl.NumberFormat(locale).format(value);
}

const PLAN_COLOR: Record<PaidPlan, string> = {
  basic: "#2563eb",
  pro: "#9333ea",
};

const PLAN_ART: Record<PaidPlan, { src: string; width: number; height: number }> = {
  basic: { src: "/subscriptions/plan-premium-v1.webp", width: 1489, height: 496 },
  pro: { src: "/subscriptions/plan-pro-v2.webp", width: 1338, height: 511 },
};
