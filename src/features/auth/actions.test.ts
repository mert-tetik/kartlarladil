import {
  deleteAccountAction,
  logoutAction,
  completeOnboardingAction,
  signInWithGoogleAction,
  updateLanguagePreferenceAction,
  updateMobileLoginLanguagePreferencesAction,
  updateThemeAction,
} from "@/features/auth/actions";
import { revalidatePath } from "next/cache";
import { DELETE_ACCOUNT_CONFIRMATION } from "@/features/auth/auth-schemas";
import { vi } from "vitest";

const mockGetUser = vi.hoisted(() => vi.fn());
const mockDeleteUser = vi.hoisted(() => vi.fn());
const mockGetUserEntitlements = vi.hoisted(() => vi.fn());
const mockSignInWithOAuth = vi.hoisted(() => vi.fn());
const mockSignOut = vi.hoisted(() => vi.fn());
const mockCreateSupabaseAdminClient = vi.hoisted(() => vi.fn());
const mockFrom = vi.hoisted(() => vi.fn());
const mockUpdate = vi.hoisted(() => vi.fn());
const mockEq = vi.hoisted(() => vi.fn());
const mockSelect = vi.hoisted(() => vi.fn());
const mockMaybeSingle = vi.hoisted(() => vi.fn());
const mockUpsert = vi.hoisted(() => vi.fn());
const mockCookieStore = vi.hoisted(() => ({
  getAll: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(() => Promise.resolve(mockCookieStore)),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

vi.mock("@/i18n/server", () => ({
  getServerLocale: vi.fn(() => Promise.resolve("en")),
}));

vi.mock("@/lib/supabase/config", () => ({
  hasSupabaseBrowserConfig: vi.fn(() => true),
  getSupabaseBrowserConfig: vi.fn(() => ({
    url: "https://foxiesdeck.supabase.co",
    publishableKey: "test-publishable-key",
  })),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(() =>
    Promise.resolve({
      auth: {
        getUser: mockGetUser,
        signInWithOAuth: mockSignInWithOAuth,
        signOut: mockSignOut,
      },
      from: mockFrom,
    }),
  ),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: mockCreateSupabaseAdminClient,
}));

vi.mock("@/features/subscriptions/subscription-service", () => ({
  getUserEntitlementsOrNull: mockGetUserEntitlements,
}));

vi.mock("@/features/auth/auth-session", () => ({
  ensureUserProfile: vi.fn(),
  getRequestOrigin: vi.fn(() => Promise.resolve("https://www.foxiesdeck.com")),
}));

describe("logoutAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockSignOut.mockResolvedValue({ error: null });
    mockCookieStore.getAll.mockReturnValue([
      { name: "sb-foxiesdeck-auth-token.0" },
      { name: "sb-foxiesdeck-auth-token.1" },
      { name: "unrelated-cookie" },
    ]);
  });

  it("returns mobile navbar logout to the forced mobile login gateway", async () => {
    const formData = new FormData();
    formData.set("mobileLogout", "1");

    await expect(logoutAction(formData)).rejects.toThrow(
      "NEXT_REDIRECT:/?mobile-gateway-login=1",
    );

    expect(mockSignOut).toHaveBeenCalledOnce();
    expect(mockSignOut).toHaveBeenCalledWith({ scope: "local" });
    expect(mockCookieStore.delete).toHaveBeenCalledWith("sb-foxiesdeck-auth-token.0");
    expect(mockCookieStore.delete).toHaveBeenCalledWith("sb-foxiesdeck-auth-token.1");
    expect(vi.mocked(revalidatePath)).toHaveBeenCalledWith("/", "layout");
  });

  it("clears the local session cookies even if Supabase sign-out fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mockSignOut.mockResolvedValue({ error: new Error("Auth API unavailable") });
    const formData = new FormData();
    formData.set("mobileLogout", "1");

    await expect(logoutAction(formData)).rejects.toThrow(
      "NEXT_REDIRECT:/?mobile-gateway-login=1",
    );

    expect(mockCookieStore.delete).toHaveBeenCalledWith("sb-foxiesdeck-auth-token.0");
    expect(mockCookieStore.delete).toHaveBeenCalledWith("sb-foxiesdeck-auth-token.1");
    expect(mockCookieStore.delete).not.toHaveBeenCalledWith("unrelated-cookie");
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("clears the local session cookies if the Supabase sign-out request throws", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mockSignOut.mockRejectedValue(new Error("Network unavailable"));
    const formData = new FormData();
    formData.set("mobileLogout", "1");

    await expect(logoutAction(formData)).rejects.toThrow(
      "NEXT_REDIRECT:/?mobile-gateway-login=1",
    );

    expect(mockCookieStore.delete).toHaveBeenCalledWith("sb-foxiesdeck-auth-token.0");
    expect(mockCookieStore.delete).toHaveBeenCalledWith("sb-foxiesdeck-auth-token.1");
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("keeps desktop logout on the normal home route", async () => {
    const formData = new FormData();
    formData.set("mobileLogout", "0");

    await expect(logoutAction(formData)).rejects.toThrow("NEXT_REDIRECT:/");
  });
});

describe("signInWithGoogleAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockSignInWithOAuth.mockResolvedValue({
      data: { url: "https://accounts.google.com/o/oauth2/auth" },
      error: null,
    });
  });

  it("marks native app OAuth callbacks for a safe WebView PKCE handoff", async () => {
    const formData = new FormData();
    formData.set("next", "/?mobileLanguageRefresh=1&showOffer=1");
    formData.set("nativeTwa", "1");

    await expect(signInWithGoogleAction({ status: "idle", message: "" }, formData))
      .rejects.toThrow("NEXT_REDIRECT:https://accounts.google.com/o/oauth2/auth");

    expect(mockSignInWithOAuth).toHaveBeenCalledWith(expect.objectContaining({
      provider: "google",
      options: expect.objectContaining({
        redirectTo: "https://www.foxiesdeck.com/auth/callback?next=%2F%3FmobileLanguageRefresh%3D1%26showOffer%3D1&native=1",
      }),
    }));
  });

  it("does not add the native callback marker for ordinary browser login", async () => {
    const formData = new FormData();
    formData.set("next", "/card-draw");
    formData.set("nativeTwa", "0");

    await expect(signInWithGoogleAction({ status: "idle", message: "" }, formData))
      .rejects.toThrow("NEXT_REDIRECT:https://accounts.google.com/o/oauth2/auth");

    expect(mockSignInWithOAuth).toHaveBeenCalledWith(expect.objectContaining({
      options: expect.objectContaining({
        redirectTo: "https://www.foxiesdeck.com/auth/callback?next=%2Fcard-draw",
      }),
    }));
  });
});

function makeDeleteFormData() {
  const formData = new FormData();
  formData.set("confirmation", DELETE_ACCOUNT_CONFIRMATION);
  return formData;
}

describe("deleteAccountAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "test@example.com" } },
      error: null,
    });
    mockCreateSupabaseAdminClient.mockReturnValue({
      auth: {
        admin: {
          deleteUser: mockDeleteUser,
        },
      },
    });
  });

  it("blocks account deletion server-side when the user has an active paid subscription", async () => {
    mockGetUserEntitlements.mockResolvedValue({
      plan: "pro",
      effectivePlan: "pro",
      status: "active",
      provider: "google_play",
      limits: {
        activeCards: null,
        learnedCards: null,
        aiDailyMessages: null,
        aiMonthlyMessages: null,
      },
      customerPortalUrl: null,
    });

    const result = await deleteAccountAction({ status: "idle", message: "" }, makeDeleteFormData());

    expect(result.status).toBe("error");
    expect(mockCreateSupabaseAdminClient).not.toHaveBeenCalled();
    expect(mockDeleteUser).not.toHaveBeenCalled();
  });
});

describe("updateLanguagePreferenceAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "test@example.com" } },
      error: null,
    });
    mockEq.mockResolvedValue({ error: null });
    mockUpdate.mockReturnValue({ eq: mockEq });
    mockFrom.mockReturnValue({ update: mockUpdate });
  });

  it("updates only the stored UI locale", async () => {
    await updateLanguagePreferenceAction({
      field: "preferred_ui_locale",
      value: "de",
    });

    expect(mockFrom).toHaveBeenCalledWith("user_profiles");
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ preferred_ui_locale: "de" }));
    expect(mockUpdate.mock.calls[0]?.[0]).toHaveProperty("updated_at");
    expect(mockEq).toHaveBeenCalledWith("user_id", "user-1");
  });

  it("updates only the stored learning language", async () => {
    await updateLanguagePreferenceAction({
      field: "preferred_language_code",
      value: "tr",
    });

    expect(mockFrom).toHaveBeenCalledWith("user_profiles");
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ preferred_language_code: "tr" }));
    expect(mockUpdate.mock.calls[0]?.[0]).toHaveProperty("updated_at");
    expect(mockEq).toHaveBeenCalledWith("user_id", "user-1");
  });

  it("ignores unsupported preference values", async () => {
    await updateLanguagePreferenceAction({
      field: "preferred_ui_locale",
      value: "not-a-locale",
    });

    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("ignores unsupported preference fields", async () => {
    await updateLanguagePreferenceAction({
      field: "theme",
      value: "ocean",
    });

    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe("updateThemeAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "test@example.com" } },
      error: null,
    });
    mockGetUserEntitlements.mockResolvedValue({ effectivePlan: "pro" });
    mockEq.mockResolvedValue({ error: null });
    mockUpdate.mockReturnValue({ eq: mockEq });
    mockFrom.mockReturnValue({ update: mockUpdate });
    mockCreateSupabaseAdminClient.mockReturnValue({ from: mockFrom });
  });

  it("persists a paid theme through the authenticated client after entitlement validation", async () => {
    const result = await updateThemeAction("ocean-dark");

    expect(result.status).toBe("success");
    expect(mockCreateSupabaseAdminClient).not.toHaveBeenCalled();
    expect(mockFrom).toHaveBeenCalledWith("user_profiles");
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ theme: "ocean-dark", updated_at: expect.any(String) }));
    expect(mockEq).toHaveBeenCalledWith("user_id", "user-1");
  });

  it("does not use the admin client for a free user's paid theme request", async () => {
    mockGetUserEntitlements.mockResolvedValue({ effectivePlan: "free" });

    const result = await updateThemeAction("ocean-dark");

    expect(result.status).toBe("error");
    expect(mockCreateSupabaseAdminClient).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});

describe("updateMobileLoginLanguagePreferencesAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "test@example.com" } },
      error: null,
    });
    mockEq.mockReturnValue({ select: mockSelect });
    mockSelect.mockReturnValue({ maybeSingle: mockMaybeSingle });
    mockMaybeSingle.mockResolvedValue({ data: { user_id: "user-1" }, error: null });
    mockUpdate.mockReturnValue({ eq: mockEq });
    mockFrom.mockReturnValue({ update: mockUpdate });
  });

  it("updates both languages but leaves avatar, tier, and onboarding state untouched", async () => {
    const formData = new FormData();
    formData.set("preferredUiLocale", "de");
    formData.set("preferredLanguageCode", "ja");

    const result = await updateMobileLoginLanguagePreferencesAction(
      { status: "idle", message: "" },
      formData,
    );

    expect(result.status).toBe("success");
    expect(mockFrom).toHaveBeenCalledWith("user_profiles");
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    const update = mockUpdate.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(update).sort()).toEqual([
      "preferred_language_code",
      "preferred_ui_locale",
      "updated_at",
    ]);
    expect(update).toMatchObject({
      preferred_language_code: "ja",
      preferred_ui_locale: "de",
    });
    expect(mockEq).toHaveBeenCalledWith("user_id", "user-1");
    expect(mockSelect).toHaveBeenCalledWith("user_id");
    expect(mockMaybeSingle).toHaveBeenCalledOnce();
    expect(vi.mocked(revalidatePath)).not.toHaveBeenCalledWith("/", "layout");
  });

  it("does not report success when no profile row was updated", async () => {
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    const formData = new FormData();
    formData.set("preferredUiLocale", "de");
    formData.set("preferredLanguageCode", "ja");

    const result = await updateMobileLoginLanguagePreferencesAction(
      { status: "idle", message: "" },
      formData,
    );

    expect(result.status).toBe("error");
  });

  it("rejects matching native and learning languages before touching Supabase", async () => {
    const formData = new FormData();
    formData.set("preferredUiLocale", "en");
    formData.set("preferredLanguageCode", "en");

    const result = await updateMobileLoginLanguagePreferencesAction(
      { status: "idle", message: "" },
      formData,
    );

    expect(result.status).toBe("error");
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe("completeOnboardingAction mobile flow", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "test@example.com" } },
      error: null,
    });
    mockUpsert.mockResolvedValue({ error: null });
    mockFrom.mockReturnValue({ upsert: mockUpsert });
  });

  it("does not revalidate the landing layout when the mobile flow stays mounted", async () => {
    const formData = new FormData();
    formData.set("preferredLanguageCode", "en");
    formData.set("preferredUiLocale", "tr");
    formData.set("preferredTier", "all");
    formData.set("profilePictureIndex", "0");
    formData.set("skipRedirect", "on");

    const result = await completeOnboardingAction({ status: "idle", message: "" }, formData);

    expect(result.status).toBe("success");
    expect(mockUpsert).toHaveBeenCalledOnce();
    expect(vi.mocked(revalidatePath)).not.toHaveBeenCalledWith("/", "layout");
  });
});
