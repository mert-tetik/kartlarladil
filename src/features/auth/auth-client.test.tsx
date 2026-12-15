import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthSessionProvider, useAuthSession } from "@/features/auth/auth-client";
import { writeCachedAuthProfile } from "@/features/auth/auth-profile-cache";
import type { AuthShellUser } from "@/features/auth/auth-types";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  from: vi.fn(),
  onAuthStateChange: vi.fn(),
  createSupabaseBrowserClient: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/lib/supabase/config", () => ({
  hasSupabaseBrowserConfig: () => true,
}));

vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: (options?: unknown) => {
    mocks.createSupabaseBrowserClient(options);
    return {
      auth: {
        getSession: mocks.getSession,
        onAuthStateChange: mocks.onAuthStateChange,
      },
      from: mocks.from,
    };
  },
}));

vi.mock("@/lib/twa-analytics", () => ({
  sendTwaAnalyticsEvent: vi.fn(),
  sendTwaRegistrationEvent: vi.fn(),
  setTwaAnalyticsUserId: vi.fn(),
}));

const initialUser: AuthShellUser = {
  id: "user-1",
  email: "test@example.com",
  profile: {
    displayName: "Test User",
    preferredLanguageCode: "en",
    preferredUiLocale: "en",
    preferredTier: "A1",
    onboardingCompleted: true,
    aiPracticePoints: 0,
    chestPoints: 0,
    streakPoints: 0,
    missionPoints: 0,
    quizResultPoints: 0,
    quizResultMedals: 0,
    gamePoints: 0,
    gemPoints: 0,
    blueGems: 0,
    greenGems: 0,
    purpleGems: 0,
    pushMarketingEnabled: false,
    leaderboardVisible: false,
    profilePictureIndex: null,
  },
};

const syncedProfile = {
  display_name: "Test User",
  preferred_language_code: "en",
  preferred_ui_locale: "en",
  preferred_tier: "A1",
  onboarding_completed: true,
  ai_practice_points: 0,
  chest_points: 0,
  streak_points: 0,
  mission_points: 0,
  quiz_result_points: 0,
  quiz_result_medals: 0,
  game_points: 0,
  gem_points: 0,
  blue_gems: 0,
  green_gems: 0,
  purple_gems: 0,
  push_marketing_enabled: false,
  leaderboard_visible: false,
  profile_picture_index: null,
};

let resolveInitialSession!: (result: {
  data: { session: { user: { id: string; email: string } } | null };
}) => void;

function SessionStateProbe() {
  const { user, clearUser, isSessionReady } = useAuthSession();

  return (
    <>
      <output data-testid="session-state">{user?.email ?? "signed-out"}</output>
      <output data-testid="session-ready">{String(isSessionReady)}</output>
      <button type="button" onClick={clearUser}>Sign out locally</button>
    </>
  );
}

describe("AuthSessionProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/");
    window.localStorage.clear();
    mocks.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mocks.getSession.mockReturnValue(new Promise((resolve) => {
      resolveInitialSession = resolve;
    }));
    mocks.from.mockImplementation(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: syncedProfile, error: null }),
    }));
  });

  it("does not restore a stale initial session after logout was requested", async () => {
    const user = userEvent.setup();

    render(
      <AuthSessionProvider user={initialUser}>
        <SessionStateProbe />
      </AuthSessionProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Sign out locally" }));
    expect(screen.getByTestId("session-state")).toHaveTextContent("signed-out");

    await act(async () => {
      resolveInitialSession({
        data: { session: { user: { id: initialUser.id, email: initialUser.email } } },
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mocks.from).not.toHaveBeenCalled();
    expect(screen.getByTestId("session-state")).toHaveTextContent("signed-out");
  });

  it("leaves a native Google callback code for the explicit callback handler to exchange", () => {
    window.history.replaceState(
      {},
      "",
      "/_vite-poc/auth/callback?native=1&code=opaque-code&next=%2F%3FmobileTutorial%3D1",
    );

    render(
      <AuthSessionProvider user={null} initialSessionReady>
        <SessionStateProbe />
      </AuthSessionProvider>,
    );

    expect(mocks.createSupabaseBrowserClient).toHaveBeenCalledWith({ detectSessionInUrl: false });
  });

  it("keeps the browser session when a stale server refresh temporarily reports no user", async () => {
    mocks.getSession.mockResolvedValue({
      data: { session: { user: { id: initialUser.id, email: initialUser.email } } },
      error: null,
    });

    const { rerender } = render(
      <AuthSessionProvider user={initialUser}>
        <SessionStateProbe />
      </AuthSessionProvider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    rerender(
      <AuthSessionProvider user={null}>
        <SessionStateProbe />
      </AuthSessionProvider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId("session-state")).toHaveTextContent(initialUser.email);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the matching local profile immediately and refreshes it in the background", async () => {
    let resolveBackgroundProfile!: (result: { data: typeof syncedProfile; error: null }) => void;
    writeCachedAuthProfile(initialUser.id, {
      ...initialUser.profile,
      displayName: "Cached Foxy",
      aiPracticePoints: 125,
    });
    mocks.getSession.mockResolvedValue({
      data: { session: { user: { id: initialUser.id, email: initialUser.email } } },
      error: null,
    });
    mocks.from.mockImplementation(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn(() => new Promise<{ data: typeof syncedProfile; error: null }>((resolve) => {
        resolveBackgroundProfile = resolve;
      })),
    }));

    render(
      <AuthSessionProvider user={null}>
        <SessionStateProbe />
      </AuthSessionProvider>,
    );

    await screen.findByText(initialUser.email);
    expect(screen.getByTestId("session-ready")).toHaveTextContent("true");
    expect(mocks.from).toHaveBeenCalledOnce();

    await act(async () => {
      resolveBackgroundProfile({ data: syncedProfile, error: null });
    });
  });

  it("bootstraps a missing profile after a client-side auth session is restored", async () => {
    mocks.getSession.mockResolvedValue({
      data: { session: { user: { id: initialUser.id, email: initialUser.email } } },
      error: null,
    });
    mocks.from.mockImplementation(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    }));
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ available: true, profile: initialUser.profile }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthSessionProvider user={null}>
        <SessionStateProbe />
      </AuthSessionProvider>,
    );

    expect(await screen.findByText(initialUser.email)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/profile-bootstrap", expect.objectContaining({ method: "POST" }));
    expect(screen.getByTestId("session-ready")).toHaveTextContent("true");
  });

  it("does not mark a signed-out server snapshot ready until the browser session is restored", async () => {
    render(
      <AuthSessionProvider user={null}>
        <SessionStateProbe />
      </AuthSessionProvider>,
    );

    expect(screen.getByTestId("session-ready")).toHaveTextContent("false");

    await act(async () => {
      resolveInitialSession({
        data: { session: { user: { id: initialUser.id, email: initialUser.email } } },
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId("session-state")).toHaveTextContent(initialUser.email);
    expect(screen.getByTestId("session-ready")).toHaveTextContent("true");
  });

  it("can start the public guest flow immediately when the local shell confirms no stored auth", () => {
    render(
      <AuthSessionProvider user={null} initialSessionReady>
        <SessionStateProbe />
      </AuthSessionProvider>,
    );

    expect(screen.getByTestId("session-state")).toHaveTextContent("signed-out");
    expect(screen.getByTestId("session-ready")).toHaveTextContent("true");
  });
});
