import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/native-auth/route";

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  getUser: vi.fn(),
  signUp: vi.fn(),
  from: vi.fn(),
  cookieWriter: null as null | ((cookies: Array<{ name: string; value: string; options?: Record<string, unknown> }>) => void),
  createServerClient: vi.fn(),
  ensureUserProfile: vi.fn(),
  recordAppLogin: vi.fn(),
  getRequestOrigin: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (...args: unknown[]) => mocks.createServerClient(...args),
}));

vi.mock("@/features/auth/auth-session", () => ({
  ensureUserProfile: mocks.ensureUserProfile,
  getRequestOrigin: mocks.getRequestOrigin,
}));

vi.mock("@/features/auth/login-events", () => ({
  recordAppLogin: mocks.recordAppLogin,
}));

vi.mock("@/i18n/server", () => ({ getServerLocale: vi.fn(async () => "en") }));
vi.mock("@/i18n/dictionaries", () => ({ createTranslator: () => (key: string) => key }));
vi.mock("@/lib/supabase/config", () => ({
  hasSupabaseBrowserConfig: () => true,
  getSupabaseBrowserConfig: () => ({ url: "https://project.supabase.co", publishableKey: "test-publishable-key" }),
}));

const authUser = { id: "synthetic-user", email: "learner@example.com" };

function post(body: unknown, options?: { headers?: HeadersInit }) {
  return POST(new NextRequest("https://www.foxiesdeck.com/api/native-auth", {
    method: "POST",
    headers: { "content-type": "application/json", ...options?.headers },
    body: JSON.stringify(body),
  }));
}

describe("native password auth route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.ensureUserProfile.mockResolvedValue({ onboardingCompleted: true });
    mocks.recordAppLogin.mockResolvedValue(undefined);
    mocks.getRequestOrigin.mockResolvedValue("https://www.foxiesdeck.com");
    mocks.signInWithPassword.mockImplementation(async () => {
      mocks.cookieWriter?.([{ name: "sb-project-auth-token.0", value: "synthetic-session", options: { path: "/", httpOnly: false } }]);
      return { error: null };
    });
    mocks.getUser.mockResolvedValue({ data: { user: authUser }, error: null });
    mocks.signUp.mockImplementation(async () => {
      mocks.cookieWriter?.([{ name: "sb-project-auth-token.0", value: "synthetic-session", options: { path: "/", httpOnly: false } }]);
      return { data: { user: authUser, session: { access_token: "synthetic-token" } }, error: null };
    });
    mocks.from.mockReturnValue({ update: vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) })) });
    mocks.createServerClient.mockImplementation((_url: unknown, _key: unknown, options: {
      cookies: { setAll: (cookies: Array<{ name: string; value: string; options?: Record<string, unknown> }>) => void };
    }) => {
      mocks.cookieWriter = options.cookies.setAll;
      return {
        auth: {
          signInWithPassword: mocks.signInWithPassword,
          getUser: mocks.getUser,
          signUp: mocks.signUp,
        },
        from: mocks.from,
      };
    });
  });

  it("sets the Supabase session cookie and rejects unsafe post-login destinations", async () => {
    const response = await post({
      mode: "login",
      email: " LEARNER@EXAMPLE.COM ",
      password: "correct1",
      next: "//attacker.example/",
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toContain("sb-project-auth-token.0=synthetic-session");
    expect(await response.json()).toEqual({ nextPath: "/card-draw" });
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({ email: "learner@example.com", password: "correct1" });
    expect(mocks.ensureUserProfile).toHaveBeenCalledWith(expect.anything(), authUser, { source: "password_login" });
  });

  it("rejects client-supplied identity fields before creating an auth client", async () => {
    const response = await post({
      mode: "login",
      email: "learner@example.com",
      password: "correct1",
      userId: "another-user",
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: "auth.validation.checkFields" });
    expect(mocks.createServerClient).not.toHaveBeenCalled();
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
  });

  it("persists the validated native onboarding selection and issues the session cookie on immediate signup", async () => {
    const response = await post({
      mode: "register",
      email: "learner@example.com",
      password: "correct1",
      displayName: "Learner",
      consent: "on",
      next: "/",
      onboardingUi: "tr",
      learningLanguage: "en",
      profilePictureIndex: 2,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ nextPath: "/native-launch" });
    expect(mocks.recordAppLogin).toHaveBeenCalledWith(authUser.id);
    expect(mocks.ensureUserProfile).toHaveBeenCalledWith(expect.anything(), authUser, {
      displayName: "Learner",
      source: "password_signup",
    });
    expect(mocks.from).toHaveBeenCalledWith("user_profiles");
    expect(response.headers.get("set-cookie")).toContain("synthetic-session");
  });

  it("rejects invalid onboarding metadata before contacting Supabase", async () => {
    const response = await post({
      mode: "register",
      email: "learner@example.com",
      password: "correct1",
      displayName: "Learner",
      consent: "on",
      next: "/",
      onboardingUi: "not-a-locale",
      learningLanguage: "en",
      profilePictureIndex: 2,
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: "auth.validation.checkFields" });
    expect(mocks.createServerClient).not.toHaveBeenCalled();
    expect(mocks.signUp).not.toHaveBeenCalled();
  });

  it("rejects oversized credentials without contacting Supabase", async () => {
    const response = await post({ mode: "login" }, { headers: { "content-length": "16385" } });

    expect(response.status).toBe(413);
    expect(mocks.createServerClient).not.toHaveBeenCalled();
  });
});
