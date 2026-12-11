import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { saveOnboardingProfile } from "./profile-service";

describe("saveOnboardingProfile", () => {
  it("upserts onboarding preferences through the supplied authenticated client", async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn(() => ({ upsert }));
    const supabase = { from } as unknown as SupabaseClient;

    await expect(saveOnboardingProfile(supabase, "user-1", {
      preferredLanguageCode: "de",
      preferredUiLocale: "tr",
      preferredTier: "B1",
      profilePictureIndex: 4,
    })).resolves.toEqual({ error: null });

    expect(from).toHaveBeenCalledWith("user_profiles");
    expect(upsert).toHaveBeenCalledWith({
      user_id: "user-1",
      preferred_language_code: "de",
      preferred_ui_locale: "tr",
      preferred_tier: "B1",
      profile_picture_index: 4,
      onboarding_completed: true,
      updated_at: expect.any(String),
    }, { onConflict: "user_id" });
  });

  it("preserves an existing tier when a legacy mobile client omits it", async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const supabase = { from: vi.fn(() => ({ upsert })) } as unknown as SupabaseClient;

    await saveOnboardingProfile(supabase, "user-1", {
      preferredLanguageCode: "en",
      preferredUiLocale: "tr",
      profilePictureIndex: 2,
    });

    expect(upsert.mock.calls[0]?.[0]).not.toHaveProperty("preferred_tier");
  });
});
