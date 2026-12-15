import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { completeOnboardingAction, loginAction, logoutAction, registerAction, updateLanguagePreferenceAction, updateProfileAction } from "./auth-actions";
import { registerLocalNavigator } from "./http";

const mocks = vi.hoisted(() => ({ reloadWithinPoc: vi.fn() }));

vi.mock("./http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./http")>();
  return { ...actual, reloadWithinPoc: mocks.reloadWithinPoc };
});

vi.mock("@/lib/supabase/config", () => ({ hasSupabaseBrowserConfig: () => false }));

describe("Vite auth action adapters", () => {
  beforeEach(() => {
    mocks.reloadWithinPoc.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.sessionStorage.removeItem("foxiesdeck:mobile-logout-auth");
    registerLocalNavigator(null);
  });

  it("posts mobile logout before switching the auth gateway to login", async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ status: "success", message: "" }),
      { status: 200, headers: { "content-type": "application/json" } },
    ));
    const navigate = vi.fn();
    const dispatchEvent = vi.spyOn(window, "dispatchEvent");
    vi.stubGlobal("fetch", fetchMock);
    registerLocalNavigator(navigate);
    const formData = new FormData();
    formData.set("mobileLogout", "1");

    await expect(logoutAction(formData)).resolves.toEqual({ status: "success", message: "" });

    expect(fetchMock).toHaveBeenCalledWith("/api/mobile/v1/auth-actions", expect.objectContaining({
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify({ operation: "logout", mobileLogout: "1" }),
    }));
    expect(window.sessionStorage.getItem("foxiesdeck:mobile-logout-auth")).toBe("1");
    expect(dispatchEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "foxiesdeck:mobile-logout-auth-requested" }),
    );
    expect(navigate).toHaveBeenCalledWith("/login", undefined);
  });

  it("does not switch the auth gateway when mobile logout is rejected", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(
      JSON.stringify({ status: "error", message: "Unable to sign out." }),
      { status: 503, headers: { "content-type": "application/json" } },
    )));
    const navigate = vi.fn();
    const dispatchEvent = vi.spyOn(window, "dispatchEvent");
    registerLocalNavigator(navigate);
    const formData = new FormData();
    formData.set("mobileLogout", "1");

    await expect(logoutAction(formData)).resolves.toEqual({ status: "error", message: "Unable to sign out." });

    expect(window.sessionStorage.getItem("foxiesdeck:mobile-logout-auth")).toBeNull();
    expect(dispatchEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "foxiesdeck:mobile-logout-auth-requested" }),
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it("posts password login to the versioned API and reloads the local app at its safe server destination", async () => {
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
    expect(mocks.reloadWithinPoc).toHaveBeenCalledWith("/register/preferences?next=%2F");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("preserves the selected onboarding tier in the versioned mobile request", async () => {
    const fetchMock = vi.fn(async () => new Response("{\"status\":\"success\"}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const formData = new FormData();
    formData.set("preferredUiLocale", "tr");
    formData.set("preferredLanguageCode", "de");
    formData.set("preferredTier", "B1");
    formData.set("profilePictureIndex", "4");

    await expect(completeOnboardingAction({ status: "idle", message: "" }, formData)).resolves.toEqual({
      status: "success",
      message: "",
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/mobile/v1/onboarding", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ uiLocale: "tr", learningLanguage: "de", preferredTier: "B1", profilePictureIndex: 4 }),
    }));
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
    expect(mocks.reloadWithinPoc).not.toHaveBeenCalled();
  });

  it("reloads the Vite document after a successful email registration with an active session", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(
      JSON.stringify({ nextPath: "/native-launch?mobileTutorial=1" }),
      { status: 200, headers: { "content-type": "application/json" } },
    )));
    const formData = new FormData();
    formData.set("email", "learner@example.test");
    formData.set("password", "synthetic-password");
    formData.set("next", "/?mobileTutorial=1");

    await registerAction({ status: "idle", message: "" }, formData);

    expect(mocks.reloadWithinPoc).toHaveBeenCalledWith("/native-launch?mobileTutorial=1");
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
