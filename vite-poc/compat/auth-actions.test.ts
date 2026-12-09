import { afterEach, describe, expect, it, vi } from "vitest";
import { loginAction, updateLanguagePreferenceAction, updateProfileAction } from "./auth-actions";
import { registerLocalNavigator } from "./http";

describe("Vite auth action adapters", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    registerLocalNavigator(null);
  });

  it("posts password login to the versioned API and navigates to its safe server destination", async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ nextPath: "/register/preferences?next=%2F" }),
      { status: 200, headers: { "content-type": "application/json" } },
    ));
    const navigate = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    registerLocalNavigator(navigate);

    const formData = new FormData();
    formData.set("email", "learner@example.test");
    formData.set("password", "synthetic-password");
    formData.set("next", "/");

    await expect(loginAction({ status: "idle", message: "" }, formData)).resolves.toEqual({
      status: "success",
      message: "",
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/mobile/v1/auth", expect.objectContaining({
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: expect.objectContaining({
        "X-FoxiesDeck-Client": "android-vite",
        "X-FoxiesDeck-API-Version": "1",
      }),
      body: JSON.stringify({
        mode: "login",
        email: "learner@example.test",
        password: "synthetic-password",
        displayName: "",
        consent: "",
        next: "/",
      }),
    }));
    expect(navigate).toHaveBeenCalledWith("/register/preferences?next=%2F", undefined);
  });

  it("keeps the login form in place and exposes a server error without navigating", async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ message: "Invalid credentials." }),
      { status: 401, headers: { "content-type": "application/json" } },
    ));
    const navigate = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    registerLocalNavigator(navigate);
    const formData = new FormData();
    formData.set("email", "learner@example.test");
    formData.set("password", "wrong-synthetic-password");

    await expect(loginAction({ status: "idle", message: "" }, formData)).resolves.toEqual({
      status: "error",
      message: "Invalid credentials.",
    });
    expect(navigate).not.toHaveBeenCalled();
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
