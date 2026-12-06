import { afterEach, describe, expect, it, vi } from "vitest";
import { updateLanguagePreferenceAction } from "./auth-actions";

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
});
