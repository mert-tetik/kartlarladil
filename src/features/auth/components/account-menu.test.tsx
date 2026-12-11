import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { AuthSessionProvider, useAuthSession } from "@/features/auth/auth-client";
import type { AuthShellUser } from "@/features/auth/auth-types";
import { AccountMenu } from "@/features/auth/components/account-menu";
import { LocaleProvider } from "@/i18n/locale-provider";

const subscriptionMock = vi.hoisted(() => ({ effectivePlan: "free" as "free" | "basic" | "pro" }));

vi.mock("@/features/progress/progress-client", () => ({
  useProgressStats: () => ({
    stats: {
      totalPoints: 500,
      totalCards: 10,
      activeCards: 4,
      learnedCards: 6,
      rank: { id: "baslangic", label: "Starter", minPoints: 0, icon: "book" },
      nextRank: { id: "kart-ciragi", label: "Card Apprentice", minPoints: 200, icon: "book" },
      pointsToNextRank: 100,
      rankProgressPercent: 50,
      tierStats: [
        { tier: "A1", total: 1, learned: 1, points: 50 },
        { tier: "A2", total: 1, learned: 1, points: 50 },
        { tier: "B1", total: 1, learned: 1, points: 75 },
        { tier: "B2", total: 1, learned: 1, points: 75 },
        { tier: "C1", total: 1, learned: 1, points: 100 },
      ],
      languageStats: [],
    },
  }),
}));

vi.mock("@/features/subscriptions/subscription-client", () => ({
  useSubscription: () => ({
    entitlements: { effectivePlan: subscriptionMock.effectivePlan },
    isLoading: false,
  }),
}));

vi.mock("@/features/auth/components/theme-picker-dialog", () => ({
  ThemePickerDialog: () => null,
}));

vi.mock("@/features/auth/actions", () => ({
  logoutAction: vi.fn(),
}));

vi.mock("@/lib/vibration", async () => {
  const actual = await vi.importActual<typeof import("@/lib/vibration")>("@/lib/vibration");
  return {
    ...actual,
    useVibration: () => ({
      supported: false,
      enabled: false,
      toggle: vi.fn(),
      trigger: vi.fn(),
    }),
  };
});

const testUser: AuthShellUser = {
  id: "user-1",
  email: "test@example.com",
  profile: {
    displayName: "Test User",
    preferredLanguageCode: "en",
    preferredUiLocale: "tr",
    preferredTier: "A1",
    onboardingCompleted: true,
    aiPracticePoints: 0,
    chestPoints: 0,
    theme: "default",
  },
};

function AuthSessionProbe() {
  const { user } = useAuthSession();
  return <span data-testid="auth-session-user">{user?.id ?? "signed-out"}</span>;
}

describe("AccountMenu", () => {
  it("centers account identity and omits rank, profile, theme, and subscription links", async () => {
    const user = userEvent.setup();
    const matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    Object.defineProperty(window, "matchMedia", { configurable: true, value: matchMedia });

    render(
      <AuthSessionProvider user={testUser}>
        <LocaleProvider initialLocale="tr">
          <AccountMenu user={testUser} navbar />
        </LocaleProvider>
      </AuthSessionProvider>,
    );

    await waitFor(() => expect(matchMedia).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: /hesap men\u00fcs\u00fc/i }));

    expect(screen.getByRole("menu")).toHaveClass("animate-menu-pop");
    expect(screen.getByText("Test User")).toBeInTheDocument();
    expect(screen.getByText("test@example.com")).toBeInTheDocument();
    expect(document.querySelector('a[href="/profile"]')).not.toBeInTheDocument();
    expect(document.querySelector('a[href="/pricing"]')).not.toBeInTheDocument();
    expect(document.querySelector('a[href="/contact"]')).toBeInTheDocument();
    expect(screen.queryByText("A1")).not.toBeInTheDocument();
  });

  it("plays the close animation before removing the account menu", async () => {
    const user = userEvent.setup();

    render(
      <AuthSessionProvider user={testUser}>
        <LocaleProvider initialLocale="tr">
          <AccountMenu user={testUser} navbar />
        </LocaleProvider>
      </AuthSessionProvider>,
    );

    const trigger = screen.getByRole("button", { name: /hesap men\u00fcs\u00fc/i });
    await user.click(trigger);
    const menu = document.querySelector<HTMLElement>('[role="menu"]');
    expect(menu).toHaveClass("animate-menu-pop");

    await user.click(trigger);
    expect(menu).toHaveClass("animate-menu-pop-out");
    expect(menu).toHaveAttribute("aria-hidden", "true");
    expect(menu).toHaveAttribute("inert");
    await waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeInTheDocument());
  });

  it("does not switch mobile auth before the logout form action handles sign-out", async () => {
    const user = userEvent.setup();
    const dispatchEvent = vi.spyOn(window, "dispatchEvent");
    const matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    Object.defineProperty(window, "matchMedia", { configurable: true, value: matchMedia });

    render(
      <AuthSessionProvider user={testUser}>
        <LocaleProvider initialLocale="tr">
          <AuthSessionProbe />
          <AccountMenu user={testUser} navbar />
        </LocaleProvider>
      </AuthSessionProvider>,
    );

    await waitFor(() => expect(matchMedia).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: /hesap menüsü/i }));
    await user.click(screen.getByRole("menuitem", { name: /çıkış yap/i }));

    expect(screen.getByRole("menu").querySelector('input[name="mobileLogout"]')).toHaveValue("1");
    expect(window.sessionStorage.getItem("foxiesdeck:mobile-logout-auth")).toBeNull();
    expect(screen.getByTestId("auth-session-user")).toHaveTextContent("user-1");
    expect(dispatchEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "foxiesdeck:mobile-logout-auth-requested" }),
    );
  });

  it("uses a muted full-width plan color for paid account details", async () => {
    subscriptionMock.effectivePlan = "pro";
    const user = userEvent.setup();

    try {
      render(
        <AuthSessionProvider user={testUser}>
          <LocaleProvider initialLocale="tr">
            <AccountMenu user={testUser} />
          </LocaleProvider>
        </AuthSessionProvider>,
      );

      await user.click(screen.getByLabelText("Hesap menüsü"));

      const identitySection = document.querySelector("[data-account-menu-identity]");
      expect(identitySection).toHaveAttribute("data-account-menu-plan", "pro");
      expect(identitySection).toHaveClass("bg-purple-950/55", "text-white");
    } finally {
      subscriptionMock.effectivePlan = "free";
    }
  });
});
