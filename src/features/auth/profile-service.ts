import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { LanguageCode, LocaleCode, PreferredTier } from "@/types/domain";

export interface OnboardingProfileInput {
  preferredLanguageCode: LanguageCode;
  preferredUiLocale: LocaleCode;
  preferredTier?: PreferredTier;
  profilePictureIndex?: number;
}

export type ProfilePreferenceField = "preferred_language_code" | "preferred_ui_locale" | "theme";

/** Writes a validated, self-owned preference through the authenticated Supabase client. */
export async function updateUserProfilePreference(
  supabase: SupabaseClient,
  userId: string,
  field: ProfilePreferenceField,
  value: string,
) {
  const { error } = await supabase
    .from("user_profiles")
    .update({ [field]: value, updated_at: new Date().toISOString() })
    .eq("user_id", userId);

  return { error };
}

/** Shared persistence boundary for Next Server Actions and the versioned mobile API. */
export async function saveOnboardingProfile(
  supabase: SupabaseClient,
  userId: string,
  input: OnboardingProfileInput,
) {
  const { error } = await supabase.from("user_profiles").upsert(
    {
      user_id: userId,
      preferred_language_code: input.preferredLanguageCode,
      preferred_ui_locale: input.preferredUiLocale,
      ...(input.preferredTier !== undefined ? { preferred_tier: input.preferredTier } : {}),
      ...(input.profilePictureIndex !== undefined
        ? { profile_picture_index: input.profilePictureIndex }
        : {}),
      onboarding_completed: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );

  return { error };
}
