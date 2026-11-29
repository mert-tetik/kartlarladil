"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { AuthActionState } from "@/features/auth/auth-types";
import {
  createValidationErrorState,
  deleteAccountSchema,
  getFormString,
  loginSchema,
  mobileLoginLanguagePreferencesSchema,
  onboardingSchema,
  profilePictureIndexSchema,
  profileSchema,
  registerSchema,
  resetPasswordSchema,
  updatePasswordSchema,
} from "@/features/auth/auth-schemas";
import { DEFAULT_AUTH_REDIRECT, getSafeNextPath } from "@/features/auth/auth-redirects";
import { ensureUserProfile, getRequestOrigin } from "@/features/auth/auth-session";
import { getGoogleOAuthRedirectTo } from "@/features/auth/google-oauth-redirects";
import { recordAppLogin } from "@/features/auth/login-events";
import {
  getMobileTutorialPreferences,
  MOBILE_GATEWAY_LOGIN_HREF,
} from "@/features/auth/mobile-auth-paths";
import { createTranslator } from "@/i18n/dictionaries";
import { getServerLocale } from "@/i18n/server";
import { getUserEntitlementsOrNull } from "@/features/subscriptions/subscription-service";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseBrowserConfig, hasSupabaseBrowserConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabasePasswordRecoveryClient } from "@/lib/supabase/password-recovery";
import { THEMES, isThemePaid } from "@/lib/themes";
import { isLanguageCode, isLocaleCode } from "@/data/languages";
import type { LocaleCode } from "@/types/domain";

async function getActionText() {
  const locale = await getServerLocale();
  return {
    locale,
    t: createTranslator(locale),
  };
}

function authNotConfiguredState(locale: LocaleCode): AuthActionState {
  return {
    status: "error",
    message: createTranslator(locale)("auth.message.notConfigured"),
  };
}

async function createActionSupabaseClient() {
  if (!hasSupabaseBrowserConfig()) {
    return null;
  }

  return createSupabaseServerClient();
}

export async function loginAction(_state: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const { locale, t } = await getActionText();
  const parsed = loginSchema.safeParse({
    email: getFormString(formData, "email"),
    password: getFormString(formData, "password"),
    next: getFormString(formData, "next"),
  });

  if (!parsed.success) {
    return createValidationErrorState(parsed.error, locale);
  }

  const supabase = await createActionSupabaseClient();

  if (!supabase) {
    return authNotConfiguredState(locale);
  }

  const { email, password } = parsed.data;
  const nextPath = getSafeNextPath(parsed.data.next, DEFAULT_AUTH_REDIRECT);
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return {
      status: "error",
      message: t("auth.message.invalidCredentials"),
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    await recordAppLogin(user.id);
    const { onboardingCompleted } = await ensureUserProfile(supabase, user, { source: "password_login" });

    if (!onboardingCompleted && !getMobileTutorialPreferences(nextPath)) {
      redirect(`/register/preferences?next=${encodeURIComponent(nextPath)}`);
    }
  }

  revalidatePath("/", "layout");
  redirect(nextPath);
}

export async function registerAction(_state: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const { locale, t } = await getActionText();
  const parsed = registerSchema.safeParse({
    email: getFormString(formData, "email"),
    password: getFormString(formData, "password"),
    displayName: getFormString(formData, "displayName"),
    next: getFormString(formData, "next"),
    consent: getFormString(formData, "consent"),
  });

  if (!parsed.success) {
    return createValidationErrorState(parsed.error, locale);
  }

  const supabase = await createActionSupabaseClient();

  if (!supabase) {
    return authNotConfiguredState(locale);
  }

  const nextPath = getSafeNextPath(parsed.data.next, DEFAULT_AUTH_REDIRECT);
  const origin = await getRequestOrigin();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
      data: { display_name: parsed.data.displayName },
    },
  });

  if (error) {
    return {
      status: "error",
      message: t("auth.message.registerFailed"),
    };
  }

  if (data.session && data.user) {
    await ensureUserProfile(supabase, data.user, {
      displayName: parsed.data.displayName,
      source: "password_signup",
    });
    revalidatePath("/", "layout");
    if (getMobileTutorialPreferences(nextPath)) {
      redirect(nextPath);
    }
    redirect(`/register/preferences?next=${encodeURIComponent(nextPath)}`);
  }

  return {
    status: "success",
    message: t("auth.message.registerConfirmation"),
  };
}

export async function resetPasswordAction(_state: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const { locale, t } = await getActionText();
  const parsed = resetPasswordSchema.safeParse({
    email: getFormString(formData, "email"),
  });

  if (!parsed.success) {
    return createValidationErrorState(parsed.error, locale);
  }

  const supabase = createSupabasePasswordRecoveryClient();

  if (!supabase) {
    return authNotConfiguredState(locale);
  }

  const origin = await getRequestOrigin();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/recovery?next=${encodeURIComponent("/account/update-password?recovery=1")}`,
  });

  if (error) {
    return {
      status: "error",
      message: t("auth.message.resetFailed"),
    };
  }

  return {
    status: "success",
    message: t("auth.message.resetSent"),
  };
}

export async function updatePasswordAction(_state: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const { locale, t } = await getActionText();
  const parsed = updatePasswordSchema.safeParse({
    password: getFormString(formData, "password"),
    confirmPassword: getFormString(formData, "confirmPassword"),
  });

  if (!parsed.success) {
    return createValidationErrorState(parsed.error, locale);
  }

  const supabase = await createActionSupabaseClient();

  if (!supabase) {
    return authNotConfiguredState(locale);
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      status: "error",
      message: t("auth.message.passwordAuthRequired"),
    };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });

  if (error) {
    return {
      status: "error",
      message: t("auth.message.passwordUpdateFailed"),
    };
  }

  return {
    status: "success",
    message: t("auth.message.passwordUpdated"),
  };
}

export async function updateProfileAction(_state: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const { locale, t } = await getActionText();
  const leaderboardVisible = getFormString(formData, "leaderboardVisible") === "on";
  const parsed = profileSchema.safeParse({
    displayName: getFormString(formData, "displayName"),
    preferredLanguageCode: getFormString(formData, "preferredLanguageCode"),
    preferredUiLocale: getFormString(formData, "preferredUiLocale") || locale,
    preferredTier: getFormString(formData, "preferredTier"),
  });

  if (!parsed.success) {
    return createValidationErrorState(parsed.error, locale);
  }

  const supabase = await createActionSupabaseClient();

  if (!supabase) {
    return authNotConfiguredState(locale);
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      status: "error",
      message: t("auth.message.profileAuthRequired"),
    };
  }

  const { error } = await supabase.from("user_profiles").upsert(
    {
      user_id: user.id,
      display_name: parsed.data.displayName,
      preferred_language_code: parsed.data.preferredLanguageCode,
      preferred_ui_locale: parsed.data.preferredUiLocale ?? locale,
      preferred_tier: parsed.data.preferredTier,
      leaderboard_visible: leaderboardVisible,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );

  if (error) {
    return {
      status: "error",
      message: t("auth.message.profileSaveFailed"),
    };
  }

  revalidatePath("/", "layout");
  revalidatePath("/account/settings");

  return {
    status: "success",
    message: t("auth.message.profileSaved"),
  };
}

export async function updateLanguagePreferenceAction(
  update: unknown,
): Promise<void> {
  if (
    !update ||
    typeof update !== "object" ||
    !("field" in update) ||
    !("value" in update) ||
    typeof update.field !== "string" ||
    typeof update.value !== "string"
  ) {
    return;
  }

  const supabase = await createActionSupabaseClient();

  if (!supabase) {
    return;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return;
  }

  if (update.field === "preferred_language_code") {
    if (!isLanguageCode(update.value)) {
      return;
    }

    await supabase
      .from("user_profiles")
      .update({ preferred_language_code: update.value })
      .eq("user_id", user.id);
    return;
  }

  if (update.field !== "preferred_ui_locale") {
    return;
  }

  if (!isLocaleCode(update.value)) {
    return;
  }

  await supabase
    .from("user_profiles")
    .update({ preferred_ui_locale: update.value })
    .eq("user_id", user.id);
}

export async function updateProfilePictureAction(profilePictureIndex: number): Promise<AuthActionState> {
  const { locale, t } = await getActionText();
  const parsed = profilePictureIndexSchema.safeParse(profilePictureIndex);

  if (!parsed.success) {
    return {
      status: "error",
      message: t("auth.message.profileSaveFailed"),
    };
  }

  const supabase = await createActionSupabaseClient();

  if (!supabase) {
    return authNotConfiguredState(locale);
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      status: "error",
      message: t("auth.message.profileAuthRequired"),
    };
  }

  const { error } = await supabase
    .from("user_profiles")
    .update({
      profile_picture_index: parsed.data,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id);

  if (error) {
    return {
      status: "error",
      message: t("auth.message.profileSaveFailed"),
    };
  }

  revalidatePath("/", "layout");
  revalidatePath("/profile");

  return {
    status: "success",
    message: t("auth.message.profileSaved"),
  };
}

export async function signInWithGoogleAction(
  _state: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const { locale, t } = await getActionText();
  const supabase = await createActionSupabaseClient();

  if (!supabase) {
    return authNotConfiguredState(locale);
  }

  const nextPath = getSafeNextPath(getFormString(formData, "next"), DEFAULT_AUTH_REDIRECT);
  const nativeTwa = getFormString(formData, "nativeTwa") === "1";
  const origin = await getRequestOrigin();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: getGoogleOAuthRedirectTo(origin, nextPath, nativeTwa),
      queryParams: {
        prompt: "select_account",
      },
    },
  });

  if (error) {
    return {
      status: "error",
      message: t("auth.message.googleFailed"),
    };
  }

  if (!data.url) {
    return {
      status: "error",
      message: t("auth.message.googleNoUrl"),
    };
  }

  redirect(data.url);
}

export async function updateThemeAction(themeId: string): Promise<AuthActionState> {
  const { locale, t } = await getActionText();
  const supabase = await createActionSupabaseClient();

  if (!supabase) {
    return authNotConfiguredState(locale);
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      status: "error",
      message: t("auth.message.themeAuthRequired"),
    };
  }

  const validTheme = THEMES.find((theme) => theme.id === themeId);

  if (!validTheme) {
    return {
      status: "error",
      message: t("auth.message.invalidTheme"),
    };
  }

  if (isThemePaid(validTheme.id)) {
    const entitlements = await getUserEntitlementsOrNull(user.id);

    if (!entitlements) {
      return {
        status: "error",
        message: t("auth.message.themeSaveFailed"),
      };
    }

    if (entitlements.effectivePlan === "free") {
      return {
        status: "error",
        message: t("theme.upgradeDescription"),
      };
    }
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("user_profiles")
    .update({
      theme: validTheme.id,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id);

  if (error) {
    return {
      status: "error",
      message: t("auth.message.themeSaveFailed"),
    };
  }

  revalidatePath("/", "layout");

  return {
    status: "success",
    message: t("auth.message.themeSaved"),
  };
}

export async function logoutAction(formData: FormData) {
  const supabase = await createActionSupabaseClient();

  if (supabase) {
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) {
        console.error("[auth] Supabase local sign-out failed; clearing the local auth cookie.", error.message);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown Supabase sign-out error.";
      console.error("[auth] Supabase local sign-out threw; clearing the local auth cookie.", message);
    }

    // Server-side auth cookies are HttpOnly, so the browser cannot reliably
    // remove them when the Auth API is unavailable. Clear this project's
    // chunked session cookie locally as a guaranteed logout fallback.
    const projectRef = new URL(getSupabaseBrowserConfig().url).hostname.split(".")[0];
    const sessionCookieName = `sb-${projectRef}-auth-token`;
    const cookieStore = await cookies();
    for (const cookie of cookieStore.getAll()) {
      if (cookie.name === sessionCookieName || cookie.name.startsWith(`${sessionCookieName}.`)) {
        cookieStore.delete(cookie.name);
      }
    }
  }

  revalidatePath("/", "layout");
  redirect(getFormString(formData, "mobileLogout") === "1" ? MOBILE_GATEWAY_LOGIN_HREF : "/");
}

export async function completeOnboardingAction(
  _state: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const { locale, t } = await getActionText();
  const parsed = onboardingSchema.safeParse({
    preferredLanguageCode: getFormString(formData, "preferredLanguageCode"),
    preferredUiLocale: getFormString(formData, "preferredUiLocale") || locale,
    preferredTier: getFormString(formData, "preferredTier"),
    profilePictureIndex: getFormString(formData, "profilePictureIndex") || undefined,
    next: getFormString(formData, "next"),
    skipRedirect: getFormString(formData, "skipRedirect"),
  });

  if (!parsed.success) {
    return createValidationErrorState(parsed.error, locale);
  }

  const supabase = await createActionSupabaseClient();

  if (!supabase) {
    return authNotConfiguredState(locale);
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      status: "error",
      message: t("auth.message.profileAuthRequired"),
    };
  }

  const nextPath = getSafeNextPath(parsed.data.next, DEFAULT_AUTH_REDIRECT);
  const { error } = await supabase.from("user_profiles").upsert(
    {
      user_id: user.id,
      preferred_language_code: parsed.data.preferredLanguageCode,
      preferred_ui_locale: parsed.data.preferredUiLocale ?? locale,
      preferred_tier: parsed.data.preferredTier,
      ...(parsed.data.profilePictureIndex !== undefined ? { profile_picture_index: parsed.data.profilePictureIndex } : {}),
      onboarding_completed: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );

  if (error) {
    return {
      status: "error",
      message: t("auth.message.onboardingSaveFailed"),
    };
  }

  if (parsed.data.skipRedirect) {
    return {
      status: "success",
      message: "",
    };
  }

  revalidatePath("/", "layout");
  redirect(nextPath);
}

export async function updateMobileLoginLanguagePreferencesAction(
  _state: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const { locale, t } = await getActionText();
  const parsed = mobileLoginLanguagePreferencesSchema.safeParse({
    preferredLanguageCode: getFormString(formData, "preferredLanguageCode"),
    preferredUiLocale: getFormString(formData, "preferredUiLocale"),
  });

  if (!parsed.success) {
    return createValidationErrorState(parsed.error, locale);
  }

  const supabase = await createActionSupabaseClient();
  if (!supabase) {
    return authNotConfiguredState(locale);
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      status: "error",
      message: t("auth.message.profileAuthRequired"),
    };
  }

  const { data, error } = await supabase
    .from("user_profiles")
    .update({
      preferred_language_code: parsed.data.preferredLanguageCode,
      preferred_ui_locale: parsed.data.preferredUiLocale,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id)
    .select("user_id")
    .maybeSingle();

  if (error || !data) {
    return {
      status: "error",
      message: t("auth.message.onboardingSaveFailed"),
    };
  }

  revalidatePath("/account/settings");

  return {
    status: "success",
    message: "",
  };
}

export async function deleteAccountAction(_state: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const { locale, t } = await getActionText();
  const parsed = deleteAccountSchema.safeParse({
    confirmation: getFormString(formData, "confirmation"),
  });

  if (!parsed.success) {
    return createValidationErrorState(parsed.error, locale);
  }

  const supabase = await createActionSupabaseClient();

  if (!supabase) {
    return authNotConfiguredState(locale);
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      status: "error",
      message: t("auth.message.deleteAuthRequired"),
    };
  }

  const entitlements = await getUserEntitlementsOrNull(user.id);

  if (!entitlements) {
    return {
      status: "error",
      message: t("auth.message.deleteFailed"),
    };
  }

  if (entitlements.effectivePlan !== "free") {
    return {
      status: "error",
      message: t("auth.delete.activeSubscription"),
    };
  }

  let adminClient: ReturnType<typeof createSupabaseAdminClient>;

  try {
    adminClient = createSupabaseAdminClient();
  } catch {
    return {
      status: "error",
      message: t("auth.message.deleteNeedsSecret"),
    };
  }

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);

  if (deleteError) {
    return {
      status: "error",
      message: t("auth.message.deleteFailed"),
    };
  }

  try {
    const { error: analyticsError } = await adminClient
      .from("analytics_events")
      .insert({
        user_id: null,
        event_name: "account_deleted",
        properties: {},
      });
    if (analyticsError) {
      console.error("[analytics.events] Failed to record account deletion", analyticsError.message);
    }
  } catch (error) {
    console.error("[analytics.events] Account deletion analytics unavailable", error);
  }

  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}
