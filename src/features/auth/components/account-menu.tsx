"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { BarChart3, CreditCard, LogOut, MessageCircle, Palette, Settings, Shield, UserRound, Vibrate } from "lucide-react";
import { TIER_STYLES } from "@/data/tiers";
import { logoutAction } from "@/features/auth/actions";
import { getAccountLabel } from "@/features/auth/account-display";
import { ProfilePicture } from "@/features/auth/components/profile-picture";
import { ProfilePicturePickerDialog } from "@/features/auth/components/profile-picture-picker-dialog";
import type { AuthShellUser } from "@/features/auth/auth-types";
import { useProgressStats } from "@/features/progress/progress-client";
import { useSubscription } from "@/features/subscriptions/subscription-client";
import { RankIcon, getRankIconTone } from "@/features/progress/rank-icons";
import { ThemePickerDialog } from "@/features/auth/components/theme-picker-dialog";
import { formatNumber, getRankLabel, getTierLabel } from "@/i18n/labels";
import { useLocale, useT } from "@/i18n/locale-provider";
import { cn } from "@/lib/utils";
import { canUseSuperWater, formatSuperWaterText } from "@/lib/super-water";
import { useVibration } from "@/lib/vibration";
import type { SubscriptionPlan } from "@/types/domain";

const MOBILE_LOGOUT_AUTH_KEY = "foxiesdeck:mobile-logout-auth";
const MOBILE_LOGOUT_AUTH_EVENT = "foxiesdeck:mobile-logout-auth-requested";
const MOBILE_BREAKPOINT_MEDIA_QUERY = "(max-width: 1023px)";
const ACCOUNT_MENU_EXIT_DURATION_MS = 180;

const ACCOUNT_IDENTITY_PLAN_STYLES: Record<Exclude<SubscriptionPlan, "free">, string> = {
  basic: "bg-blue-950/55",
  pro: "bg-purple-950/55",
};

function getAccountIdentityPlanStyle(plan: SubscriptionPlan) {
  return plan === "free" ? "" : ACCOUNT_IDENTITY_PLAN_STYLES[plan];
}

function AccountSubscriptionPlanImage({ mobile = false, onClose }: { mobile?: boolean; onClose: () => void }) {
  const { entitlements } = useSubscription();
  const t = useT();
  const effectivePlan = entitlements?.effectivePlan ?? "free";
  const planImage = effectivePlan === "basic"
    ? { src: "/subscriptions/plan-premium-v1.webp", width: 1489, height: 496 }
    : effectivePlan === "pro"
      ? { src: "/subscriptions/plan-pro-v2.webp", width: 1338, height: 511 }
      : null;

  if (!planImage) return null;

  return (
    <Link
      href="/pricing"
      onClick={onClose}
      aria-label={t(`pricing.${effectivePlan}`)}
      className={cn(
        "inline-flex cursor-pointer transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
        mobile && "mt-2",
      )}
    >
      <Image
        src={planImage.src}
        alt={t(`pricing.${effectivePlan}`)}
        width={planImage.width}
        height={planImage.height}
        className="block h-6 w-auto -translate-y-0.5 rotate-0 object-contain"
      />
    </Link>
  );
}

export function AccountMenu({ user, navbar = false }: { user: AuthShellUser; navbar?: boolean }) {
  const [open, setOpen] = useState(false);
  const [menuMounted, setMenuMounted] = useState(false);
  const [menuClosing, setMenuClosing] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [profilePictureOpen, setProfilePictureOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuMountedRef = useRef(false);
  const menuClosingRef = useRef(false);
  const menuCloseTimerRef = useRef<number | null>(null);
  const { stats } = useProgressStats();
  const { locale } = useLocale();
  const t = useT();
  const { entitlements } = useSubscription();
  const { supported: vibrationSupported, enabled: vibrationEnabled, toggle: toggleVibration } = useVibration();
  const isMobileMenu = navbar && isMobileViewport;
  const effectivePlan = entitlements?.effectivePlan ?? "free";
  const hasPaidPlan = effectivePlan !== "free";
  const identityPlanStyle = getAccountIdentityPlanStyle(effectivePlan);

  const openMenu = useCallback(() => {
    if (menuCloseTimerRef.current !== null) {
      window.clearTimeout(menuCloseTimerRef.current);
      menuCloseTimerRef.current = null;
    }
    menuMountedRef.current = true;
    menuClosingRef.current = false;
    setMenuMounted(true);
    setMenuClosing(false);
    setOpen(true);
  }, []);

  const closeMenu = useCallback(() => {
    setOpen(false);
    if (!menuMountedRef.current || menuClosingRef.current) return;

    menuClosingRef.current = true;
    setMenuClosing(true);
    menuCloseTimerRef.current = window.setTimeout(() => {
      menuMountedRef.current = false;
      menuClosingRef.current = false;
      menuCloseTimerRef.current = null;
      setMenuMounted(false);
      setMenuClosing(false);
    }, ACCOUNT_MENU_EXIT_DURATION_MS);
  }, []);

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        closeMenu();
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [closeMenu]);

  useEffect(() => {
    const openFromNativeEntry = () => openMenu();
    window.addEventListener("foxiesdeck:native-open-account", openFromNativeEntry);
    return () => window.removeEventListener("foxiesdeck:native-open-account", openFromNativeEntry);
  }, [openMenu]);

  useEffect(() => () => {
    if (menuCloseTimerRef.current !== null) {
      window.clearTimeout(menuCloseTimerRef.current);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }

    const mediaQuery = window.matchMedia(MOBILE_BREAKPOINT_MEDIA_QUERY);
    const syncViewport = () => setIsMobileViewport(mediaQuery.matches);
    syncViewport();
    mediaQuery.addEventListener("change", syncViewport);

    return () => mediaQuery.removeEventListener("change", syncViewport);
  }, []);

  return (
    <div ref={rootRef} className="relative">
      <div className="relative">
        <button
          type="button"
          aria-label={t("auth.accountMenu")}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => (open ? closeMenu() : openMenu())}
          className={cn(
            "relative flex size-10 items-center justify-center rounded-full border border-border bg-background-inverse text-sm font-bold text-foreground-inverse transition-colors hover:bg-background-inverse",
            navbar && "border-white/15 bg-white text-black hover:bg-white",
            open && "ring-2 ring-border",
            navbar && open && "ring-white/20",
          )}
        >
          <ProfilePicture profilePictureIndex={user.profile.profilePictureIndex} alt={getAccountLabel(user)} className="size-full rounded-full" />
        </button>
      </div>

      {menuMounted ? (
        <div
          role="menu"
          aria-hidden={menuClosing}
          inert={menuClosing}
          className={cn(
            "absolute right-0 top-12 z-[60] w-72 rounded-lg border border-border bg-background-card p-2 text-sm shadow-2xl",
            menuClosing ? "animate-menu-pop-out pointer-events-none" : "animate-menu-pop",
          )}
        >
          {isMobileMenu ? (
            <>
              <div
                data-account-menu-identity
                data-account-menu-plan={effectivePlan}
                className={cn(
                  "-mx-2 -mt-2 flex flex-col items-center rounded-t-md px-5 py-4 text-center",
                  identityPlanStyle,
                  hasPaidPlan ? "text-white" : "text-foreground",
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    closeMenu();
                    setProfilePictureOpen(true);
                  }}
                  className="rounded-full transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  aria-label={t("profilePicture.title")}
                >
                  <ProfilePicture
                    profilePictureIndex={user.profile.profilePictureIndex}
                    alt=""
                    className={cn(
                      "size-20 rounded-full border",
                      hasPaidPlan ? "border-white/25" : "border-border",
                    )}
                  />
                </button>
                <p className="mt-3 max-w-full truncate font-semibold">{getAccountLabel(user)}</p>
                <p className={cn("mt-1 max-w-full truncate", hasPaidPlan ? "text-white/70" : "text-foreground-muted")}>{user.email}</p>
                <AccountSubscriptionPlanImage mobile onClose={closeMenu} />
              </div>
              <div className="h-px bg-border" />
              <MenuLink href="/account/settings" icon={Settings} label={t("page.account.title")} onClick={closeMenu} />
              <MenuLink href="/account/update-password" icon={Shield} label={t("auth.updatePassword.title")} onClick={closeMenu} />
            </>
          ) : (
            <>
              <div
                data-account-menu-identity
                data-account-menu-plan={effectivePlan}
                className={cn(
                  "-mx-2 -mt-2 rounded-t-md px-5 py-3",
                  identityPlanStyle,
                  hasPaidPlan ? "text-white" : "text-foreground",
                )}
              >
                <p className="font-semibold">{getAccountLabel(user)}</p>
                <p className={cn("mt-1 truncate", hasPaidPlan ? "text-white/70" : "text-foreground-muted")}>{user.email}</p>
                <div className="mt-2">
                  <AccountSubscriptionPlanImage onClose={closeMenu} />
                </div>
              </div>
              <div className="rounded-lg border border-border bg-background p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-foreground-muted">{t("rank.current")}</p>
                    <p className="mt-1 font-semibold text-foreground">{getRankLabel(stats.rank, locale)}</p>
                  </div>
                  <div className="flex items-center gap-2 rounded-full bg-background-card px-3 py-1 text-sm font-bold text-foreground">
                    <RankIcon icon={stats.rank.icon} className={cn("size-4", getRankIconTone(stats.rank.icon))} />
                    <span className={cn(canUseSuperWater(locale) && "font-super-water")}>
                      {formatSuperWaterText(locale, formatNumber(locale, stats.totalPoints))}
                    </span>
                  </div>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-background-card">
                  <div className="h-full rounded-full bg-background-inverse" style={{ width: `${stats.rankProgressPercent}%` }} />
                </div>
                <p className="mt-2 text-xs text-foreground-muted">
                  {stats.nextRank
                    ? t("rank.next", {
                        rank: getRankLabel(stats.nextRank, locale),
                        points: formatNumber(locale, stats.pointsToNextRank),
                      })
                    : t("rank.completed")}
                </p>
                <div className="mt-3 grid grid-cols-5 gap-1.5">
                  {stats.tierStats.map((tier) => {
                    const style = TIER_STYLES[tier.tier];

                    return (
                      <div
                        key={tier.tier}
                        className={cn("rounded-md border bg-background-card p-2 text-center", style.border)}
                        title={`${tier.tier} ${getTierLabel(tier.tier, locale)}: ${tier.learned}`}
                      >
                        <span className={cn("block text-xs font-bold", style.text)}>{tier.tier}</span>
                        <span className="mt-1 block text-[11px] font-semibold text-foreground-secondary">{tier.learned}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="h-px bg-border" />
              <MenuLink href="/profile" icon={BarChart3} label={t("page.profile.title")} onClick={closeMenu} />
              <MenuLink href="/account/settings" icon={Settings} label={t("page.account.title")} onClick={closeMenu} />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeMenu();
                  setThemeOpen(true);
                }}
                className="mt-1 flex w-full items-center gap-3 rounded-md px-3 py-2 text-left font-semibold text-foreground-secondary transition-colors hover:bg-background-muted hover:text-foreground"
              >
                <Palette className="size-4" aria-hidden="true" />
                {t("theme.title")}
              </button>
              <MenuLink href="/pricing" icon={CreditCard} label={t("account.subscription.title")} onClick={closeMenu} />
              <MenuLink href="/account/update-password" icon={Shield} label={t("auth.updatePassword.title")} onClick={closeMenu} />
            </>
          )}
          {isMobileMenu ? (
            <MenuLink href="/contact" icon={MessageCircle} label={t("footer.contact")} onClick={closeMenu} />
          ) : null}
          {vibrationSupported ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                toggleVibration();
              }}
              className="mt-1 flex w-full items-center justify-between rounded-md px-3 py-2 text-left font-semibold text-foreground-secondary transition-colors hover:bg-background-muted hover:text-foreground"
            >
              <span className="flex items-center gap-3">
                <Vibrate className="size-4" aria-hidden="true" />
                {t("auth.vibration")}
              </span>
              <span
                role="switch"
                aria-checked={vibrationEnabled}
                className={cn(
                  "relative inline-flex h-5 w-9 items-center rounded-full transition-colors",
                  vibrationEnabled ? "bg-emerald-500" : "bg-background-muted",
                )}
              >
                <span
                  className={cn(
                    "inline-block size-3.5 transform rounded-full bg-white transition-transform",
                    vibrationEnabled ? "translate-x-[18px]" : "translate-x-0.5",
                  )}
                />
              </span>
            </button>
          ) : null}
          <form action={logoutAction}>
            <input type="hidden" name="mobileLogout" value={isMobileMenu ? "1" : "0"} />
            <button
              type="submit"
              role="menuitem"
              onClick={() => {
                if (typeof window !== "undefined" && isMobileMenu) {
                  window.sessionStorage.setItem(MOBILE_LOGOUT_AUTH_KEY, "1");
                  window.dispatchEvent(new Event(MOBILE_LOGOUT_AUTH_EVENT));
                }
              }}
              className="mt-1 flex w-full items-center gap-3 rounded-md bg-red-600 px-3 py-2 text-left font-semibold text-foreground-inverse transition-colors hover:bg-red-700 focus-visible:outline-none"
            >
              <LogOut className="size-4" aria-hidden="true" />
              {t("auth.logout")}
            </button>
          </form>
        </div>
      ) : null}
      <ThemePickerDialog open={themeOpen} onOpenChange={setThemeOpen} />
      <ProfilePicturePickerDialog open={profilePictureOpen} onOpenChange={setProfilePictureOpen} />
    </div>
  );
}

function MenuLink({
  href,
  icon: Icon,
  label,
  onClick,
}: {
  href: string;
  icon: typeof UserRound;
  label: string;
  onClick?: () => void;
}) {
  return (
    <Link
      href={href}
      role="menuitem"
      onClick={onClick}
      className="mt-1 flex items-center gap-3 rounded-md px-3 py-2 font-semibold text-foreground-secondary transition-colors hover:bg-background-muted hover:text-foreground"
    >
      <Icon className="size-4" aria-hidden="true" />
      {label}
    </Link>
  );
}
