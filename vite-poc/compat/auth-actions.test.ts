import { afterEach, describe, expect, it, vi } from "vitest";
import { updateLanguagePreferenceAction, updateProfileAction } from "./auth-actions";

describe("Vite auth action adapters", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    { field: "preferred_language_code" as const, value: "en" },
    { field: "preferred_ui_locale" as const, value: "tr" },
  ])("persists $field through the authenticated profile API", async (input) => {
    const fetchMock = vi.fn(async () => new Response("{\"status\":\"success\"}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await updateLanguagePreferenceAction(input);

    expect(fetchMock).toHaveBeenCalledWith("/api/mobile/v1/profile", expect.objectContaining({
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify(input),
    }));
  });

  it("surfaces a failed profile save to the existing fire-and-forget caller", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));

    await expect(updateLanguagePreferenceAction({
      field: "preferred_language_code",
      value: "en",
    })).rejects.toThrow("Unable to save language preferences.");
  });

  it("maps the account settings form to the versioned authenticated profile action API", async () => {
    const fetchMock = vi.fn(async () => new Response("{\"status\":\"success\",\"message\":\"\"}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const formData = new FormData();
    formData.set("displayName", "Foxie Learner");
    formData.set("preferredLanguageCode", "de");
    formData.set("preferredUiLocale", "tr");
    formData.set("preferredTier", "B1");
    formData.set("leaderboardVisible", "on");

    await updateProfileAction({ status: "idle", message: "" }, formData);

    expect(fetchMock).toHaveBeenCalledWith("/api/mobile/v1/auth-actions", expect.objectContaining({
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: expect.objectContaining({
        "X-FoxiesDeck-Client": "android-vite",
        "X-FoxiesDeck-API-Version": "1",
      }),
      body: JSON.stringify({
        operation: "update_profile",
        displayName: "Foxie Learner",
        preferredLanguageCode: "de",
        preferredUiLocale: "tr",
        preferredTier: "B1",
        leaderboardVisible: true,
      }),
    }));
  });
});
