import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Fraunces, Manrope } from "next/font/google";
import { AppShell } from "@/components/app-shell";
import { NativeAppShell } from "@/components/native-app-shell";
import { getCurrentAuthUser } from "@/features/auth/auth-session";
import { NATIVE_LAUNCH_REQUEST_HEADER } from "@/lib/supabase/native-launch-request";
import { getUserEntitlementsOrNull } from "@/features/subscriptions/subscription-service";
import {
  DEFAULT_THEME_ID,
  getEntitledThemeId,
  getThemeById,
  getThemeCssText,
  isPaidPlan,
  isThemePaid,
} from "@/lib/themes";
import { createTranslator } from "@/i18n/dictionaries";
import { getServerLocale, getServerTextDirection } from "@/i18n/server";
import { DEFAULT_LOCALE, getLocaleDirection } from "@/i18n/config";
import { APP_NAME } from "@/lib/constants";
import { buildMetadata } from "@/lib/seo/metadata";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin", "latin-ext", "cyrillic"],
  preload: false,
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
  preload: false,
});

export const viewport: Viewport = {
  width: "device-width",
  viewportFit: "cover",
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  interactiveWidget: "resizes-visual",
};

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const isNativeLaunch = requestHeaders.get(NATIVE_LAUNCH_REQUEST_HEADER) === "1";
  const locale = isNativeLaunch ? DEFAULT_LOCALE : await getServerLocale();
  const t = createTranslator(locale);

  return buildMetadata({
    locale,
    title: APP_NAME,
    description: t("metadata.description"),
  });
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const requestHeaders = await headers();
  const isNativeLaunch = requestHeaders.get(NATIVE_LAUNCH_REQUEST_HEADER) === "1";
  const [locale, direction] = isNativeLaunch
    ? [DEFAULT_LOCALE, getLocaleDirection(DEFAULT_LOCALE)]
    : await Promise.all([getServerLocale(), getServerTextDirection()]);
  const user = isNativeLaunch ? null : await getCurrentAuthUser();
  const storedThemeId = getThemeById(user?.profile.theme ?? DEFAULT_THEME_ID).id;
  let canUsePaidTheme = false;

  if (isThemePaid(storedThemeId)) {
    const entitlements = user ? await getUserEntitlementsOrNull(user.id) : null;
    canUsePaidTheme = !!entitlements && isPaidPlan(entitlements.effectivePlan);
  }

  const themeId = getEntitledThemeId(storedThemeId, canUsePaidTheme);

  const onboardingCountryCode = requestHeaders.get("x-vercel-ip-country");

  return (
    <html lang={locale} dir={direction} className={`${manrope.variable} ${fraunces.variable} h-full antialiased`}>
      <head>
        <link rel="stylesheet" href="/offline-shell/card-design.css" />
      </head>
      <body className="min-h-full" data-theme={themeId}>
        <style id="theme-palette-vars" dangerouslySetInnerHTML={{ __html: getThemeCssText() }} />
        {isNativeLaunch ? (
          <NativeAppShell
            locale={locale}
            user={null}
            onboardingCountryCode={null}
            initialTheme={themeId}
          >
            {children}
          </NativeAppShell>
        ) : (
          <AppShell
            locale={locale}
            user={user}
            onboardingCountryCode={onboardingCountryCode}
            initialTheme={themeId}
          >
            {children}
          </AppShell>
        )}
      </body>
    </html>
  );
}
