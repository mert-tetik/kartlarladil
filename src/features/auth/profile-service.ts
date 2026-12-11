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
export type ProfilePreferenceUpdates = Partial<{
  preferred_language_code: LanguageCode;
  preferred_ui_locale: LocaleCode;
  theme: string;
}>;

/** Writes validated, self-owned preferences through the authenticated Supabase client. */
export async function updateUserProfilePreferences(
  supabase: SupabaseClient,
  userId: string,
  updates: ProfilePreferenceUpdates,
  options: { returnUpdatedRow?: boolean } = {},
) {
  const query = supabase
    .from("user_profiles")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("user_id", userId);

  if (options.returnUpdatedRow) {
    const { data, error } = await query.select("user_id").maybeSingle();
    return { data, error };
  }

  const { error } = await query;
  return { error };
}

/** Single-field adapter used by settings and the mobile profile API. */
export async function updateUserProfilePreference(
  supabase: SupabaseClient,
  userId: string,
  field: ProfilePreferenceField,
  value: string,
) {
  return updateUserProfilePreferences(supabase, userId, {
    [field]: value,
  } as ProfilePreferenceUpdates);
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
