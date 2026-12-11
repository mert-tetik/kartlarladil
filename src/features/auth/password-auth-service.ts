import "server-only";

import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { LanguageCode, LocaleCode } from "@/types/domain";
import { ensureUserProfile } from "@/features/auth/auth-session";
import { recordAppLogin } from "@/features/auth/login-events";

export interface PasswordSignupPreferences {
  preferredUiLocale: LocaleCode;
  preferredLanguageCode: LanguageCode;
  profilePictureIndex: number;
}

export type PasswordLoginResult =
  | { kind: "invalid_credentials" }
  | { kind: "authenticated"; user: User | null; onboardingCompleted: boolean };

export type PasswordSignupResult =
  | { kind: "error" }
  | { kind: "confirmation_required" }
  | { kind: "created"; user: User }
  | { kind: "onboarding_error" };

export async function loginWithPassword(
  supabase: SupabaseClient,
  credentials: { email: string; password: string },
): Promise<PasswordLoginResult> {
  const { error } = await supabase.auth.signInWithPassword(credentials);
  if (error) return { kind: "invalid_credentials" };

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { kind: "authenticated", user: null, onboardingCompleted: true };

  const [, profile] = await Promise.all([
    recordAppLogin(user.id),
    ensureUserProfile(supabase, user, { source: "password_login" }),
  ]);

  return {
    kind: "authenticated",
    user,
    onboardingCompleted: profile.onboardingCompleted,
  };
}

export async function registerWithPassword(
  supabase: SupabaseClient,
  input: {
    email: string;
    password: string;
    displayName: string | null;
    nextPath: string;
    origin: string;
    recordLogin: boolean;
    onboardingPreferences?: PasswordSignupPreferences;
  },
): Promise<PasswordSignupResult> {
  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      emailRedirectTo: `${input.origin}/auth/callback?next=${encodeURIComponent(input.nextPath)}`,
      data: { display_name: input.displayName },
    },
  });

  if (error) return { kind: "error" };
  if (!data.session || !data.user) return { kind: "confirmation_required" };

  const profileWork = ensureUserProfile(supabase, data.user, {
    displayName: input.displayName,
    source: "password_signup",
  });
  if (input.recordLogin) await Promise.all([recordAppLogin(data.user.id), profileWork]);
  else await profileWork;

  if (input.onboardingPreferences) {
    const { preferredUiLocale, preferredLanguageCode, profilePictureIndex } = input.onboardingPreferences;
    const { error: onboardingError } = await supabase.from("user_profiles").update({
      preferred_ui_locale: preferredUiLocale,
      preferred_language_code: preferredLanguageCode,
      profile_picture_index: profilePictureIndex,
      onboarding_completed: true,
      updated_at: new Date().toISOString(),
    }).eq("user_id", data.user.id);

    if (onboardingError) return { kind: "onboarding_error" };
  }

  return { kind: "created", user: data.user };
}
