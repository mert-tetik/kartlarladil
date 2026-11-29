import { isLanguageCode, isLocaleCode } from "@/data/languages";
import type { LanguageCode, LocaleCode } from "@/types/domain";

export const MOBILE_GATEWAY_LOGIN_PARAM = "mobile-gateway-login";
export const MOBILE_GATEWAY_LOGIN_HREF = `/?${MOBILE_GATEWAY_LOGIN_PARAM}=1`;

export const MOBILE_TUTORIAL_PARAM = "mobileTutorial";
export const MOBILE_ONBOARDING_UI_LOCALE_PARAM = "onboardingUi";
export const MOBILE_ONBOARDING_LANGUAGE_PARAM = "onboardingLanguage";
export const MOBILE_ONBOARDING_AVATAR_PARAM = "onboardingAvatar";

export interface MobilePreAuthOnboardingPreferences {
  preferredUiLocale: LocaleCode;
  preferredLanguageCode: LanguageCode;
  profilePictureIndex: number;
}

export function createMobileTutorialPath(
  preferences?: MobilePreAuthOnboardingPreferences | null,
): string {
  const params = new URLSearchParams({ [MOBILE_TUTORIAL_PARAM]: "1" });

  if (preferences) {
    params.set(MOBILE_ONBOARDING_UI_LOCALE_PARAM, preferences.preferredUiLocale);
    params.set(MOBILE_ONBOARDING_LANGUAGE_PARAM, preferences.preferredLanguageCode);
    params.set(MOBILE_ONBOARDING_AVATAR_PARAM, String(preferences.profilePictureIndex));
  }

  return `/?${params.toString()}`;
}

export function getMobileTutorialPreferences(path: string): MobilePreAuthOnboardingPreferences | null {
  if (!path.startsWith("/")) return null;

  let url: URL;
  try {
    url = new URL(path, "https://foxiesdeck.invalid");
  } catch {
    return null;
  }

  if (url.origin !== "https://foxiesdeck.invalid" || url.pathname !== "/" ||
      url.searchParams.get(MOBILE_TUTORIAL_PARAM) !== "1") {
    return null;
  }

  const preferredUiLocale = url.searchParams.get(MOBILE_ONBOARDING_UI_LOCALE_PARAM);
  const preferredLanguageCode = url.searchParams.get(MOBILE_ONBOARDING_LANGUAGE_PARAM);
  const rawProfilePictureIndex = url.searchParams.get(MOBILE_ONBOARDING_AVATAR_PARAM);
  const profilePictureIndex = Number(rawProfilePictureIndex);

  if (
    !preferredUiLocale ||
    !isLocaleCode(preferredUiLocale) ||
    !preferredLanguageCode ||
    !isLanguageCode(preferredLanguageCode) ||
    preferredLanguageCode === preferredUiLocale ||
    !rawProfilePictureIndex ||
    !/^\d+$/.test(rawProfilePictureIndex) ||
    !Number.isInteger(profilePictureIndex) ||
    profilePictureIndex < 0 ||
    profilePictureIndex > 18
  ) {
    return null;
  }

  return { preferredUiLocale, preferredLanguageCode, profilePictureIndex };
}
