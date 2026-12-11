import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  saveOnboardingProfile,
  updateUserProfilePreference,
  updateUserProfilePreferences,
} from "./profile-service";

function makePreferenceUpdateClient() {
  const maybeSingle = vi.fn().mockResolvedValue({ data: { user_id: "user-1" }, error: null });
  const select = vi.fn(() => ({ maybeSingle }));
  const eq = vi.fn(() => ({ select }));
  const update = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ update }));
  return {
    client: { from } as unknown as SupabaseClient,
    from,
    update,
    eq,
    select,
    maybeSingle,
  };
}

describe("updateUserProfilePreferences", () => {
  it("updates multiple self-owned preferences and confirms a profile row was affected", async () => {
    const query = makePreferenceUpdateClient();
    const supabase = query.client;

    await expect(updateUserProfilePreferences(supabase, "user-1", {
      preferred_language_code: "ja",
      preferred_ui_locale: "de",
    }, { returnUpdatedRow: true })).resolves.toEqual({ data: { user_id: "user-1" }, error: null });

    expect(query.from).toHaveBeenCalledWith("user_profiles");
    expect(query.update).toHaveBeenCalledWith({
      preferred_language_code: "ja",
      preferred_ui_locale: "de",
      updated_at: expect.any(String),
    });
    expect(query.eq).toHaveBeenCalledWith("user_id", "user-1");
    expect(query.select).toHaveBeenCalledWith("user_id");
    expect(query.maybeSingle).toHaveBeenCalledOnce();
  });

  it("keeps the single-preference adapter on the same shared persistence path", async () => {
    const query = makePreferenceUpdateClient();

    await updateUserProfilePreference(query.client, "user-1", "preferred_ui_locale", "tr");

    expect(query.update).toHaveBeenCalledWith({
      preferred_ui_locale: "tr",
      updated_at: expect.any(String),
    });
  });

  it("returns no row when RLS or a missing profile prevents an update", async () => {
    const query = makePreferenceUpdateClient();
    query.maybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(updateUserProfilePreferences(query.client, "user-1", {
      preferred_ui_locale: "tr",
    }, { returnUpdatedRow: true })).resolves.toEqual({ data: null, error: null });
  });
});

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
