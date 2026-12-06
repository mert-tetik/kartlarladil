import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { loginWithPassword, registerWithPassword } from "@/features/auth/password-auth-service";

const mocks = vi.hoisted(() => ({
  ensureUserProfile: vi.fn(),
  recordAppLogin: vi.fn(),
}));

vi.mock("@/features/auth/auth-session", () => ({
  ensureUserProfile: mocks.ensureUserProfile,
}));

vi.mock("@/features/auth/login-events", () => ({
  recordAppLogin: mocks.recordAppLogin,
}));

const user = { id: "auth-user-1", email: "learner@example.com" } as User;

function makeSupabase() {
  const client = {
    auth: {
      signInWithPassword: vi.fn(),
      getUser: vi.fn(),
      signUp: vi.fn(),
    },
    from: vi.fn(() => ({
      update: vi.fn(() => ({
        eq: vi.fn(async () => ({ error: null })),
      })),
    })),
  };
  return client as unknown as SupabaseClient;
}

describe("shared password auth service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.recordAppLogin.mockResolvedValue(undefined);
    mocks.ensureUserProfile.mockResolvedValue({ onboardingCompleted: true });
  });

  it("shares password login, login telemetry, and profile bootstrap for every server entry point", async () => {
    const supabase = makeSupabase();
    vi.mocked(supabase.auth.signInWithPassword).mockResolvedValue({ data: { user, session: null }, error: null } as never);
    vi.mocked(supabase.auth.getUser).mockResolvedValue({ data: { user }, error: null } as never);
    mocks.ensureUserProfile.mockResolvedValue({ onboardingCompleted: false });

    await expect(loginWithPassword(supabase, {
      email: "learner@example.com",
      password: "password1",
    })).resolves.toEqual({
      kind: "authenticated",
      user,
      onboardingCompleted: false,
    });

    expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "learner@example.com",
      password: "password1",
    });
    expect(mocks.recordAppLogin).toHaveBeenCalledWith(user.id);
    expect(mocks.ensureUserProfile).toHaveBeenCalledWith(supabase, user, { source: "password_login" });
  });

  it("returns a credential failure without reading or creating a profile", async () => {
    const supabase = makeSupabase();
    vi.mocked(supabase.auth.signInWithPassword).mockResolvedValue({ data: { user: null, session: null }, error: new Error("invalid") } as never);

    await expect(loginWithPassword(supabase, {
      email: "learner@example.com",
      password: "wrong-password",
    })).resolves.toEqual({ kind: "invalid_credentials" });

    expect(supabase.auth.getUser).not.toHaveBeenCalled();
    expect(mocks.ensureUserProfile).not.toHaveBeenCalled();
    expect(mocks.recordAppLogin).not.toHaveBeenCalled();
  });

  it("uses the same signup request and profile bootstrap while preserving the confirmation-required path", async () => {
    const supabase = makeSupabase();
    vi.mocked(supabase.auth.signUp).mockResolvedValue({
      data: { user, session: null },
      error: null,
    } as never);

    await expect(registerWithPassword(supabase, {
      email: "learner@example.com",
      password: "password1",
      displayName: "Learner",
      nextPath: "/?mobileTutorial=1&onboardingLanguage=de",
      origin: "https://www.foxiesdeck.com",
      recordLogin: false,
    })).resolves.toEqual({ kind: "confirmation_required" });

    expect(supabase.auth.signUp).toHaveBeenCalledWith({
      email: "learner@example.com",
      password: "password1",
      options: {
        emailRedirectTo: "https://www.foxiesdeck.com/auth/callback?next=%2F%3FmobileTutorial%3D1%26onboardingLanguage%3Dde",
        data: { display_name: "Learner" },
      },
    });
    expect(mocks.ensureUserProfile).not.toHaveBeenCalled();
    expect(mocks.recordAppLogin).not.toHaveBeenCalled();
  });

  it("applies mobile onboarding only after an authenticated signup and records its login", async () => {
    const supabase = makeSupabase();
    vi.mocked(supabase.auth.signUp).mockResolvedValue({
      data: { user, session: { access_token: "synthetic-token" } },
      error: null,
    } as never);

    await expect(registerWithPassword(supabase, {
      email: "learner@example.com",
      password: "password1",
      displayName: "Learner",
      nextPath: "/",
      origin: "https://www.foxiesdeck.com",
      recordLogin: true,
      onboardingPreferences: {
        preferredUiLocale: "tr",
        preferredLanguageCode: "en",
        profilePictureIndex: 2,
      },
    })).resolves.toEqual({ kind: "created", user });

    expect(mocks.recordAppLogin).toHaveBeenCalledWith(user.id);
    expect(mocks.ensureUserProfile).toHaveBeenCalledWith(supabase, user, {
      displayName: "Learner",
      source: "password_signup",
    });
    expect(supabase.from).toHaveBeenCalledWith("user_profiles");
    const updateBuilder = vi.mocked(supabase.from).mock.results[0]?.value as {
      update: ReturnType<typeof vi.fn>;
    };
    expect(updateBuilder.update).toHaveBeenCalledWith(expect.objectContaining({
      preferred_ui_locale: "tr",
      preferred_language_code: "en",
      profile_picture_index: 2,
      onboarding_completed: true,
    }));
  });
});
