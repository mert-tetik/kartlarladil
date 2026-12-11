import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { useAuthSessionMock, useSubscriptionMock } = vi.hoisted(() => ({
  useAuthSessionMock: vi.fn(),
  useSubscriptionMock: vi.fn(),
}));

vi.mock("@/features/auth/auth-client", () => ({ useAuthSession: useAuthSessionMock }));
vi.mock("@/features/subscriptions/subscription-client", () => ({ useSubscription: useSubscriptionMock }));
vi.mock("@/i18n/locale-provider", () => ({ useT: () => (key: string) => key }));
vi.mock("@/features/auth/components/account-settings-form", () => ({
  AccountSettingsForm: () => <div data-testid="account-settings-form" />,
}));
vi.mock("@/features/auth/components/delete-account-form", () => ({
  DeleteAccountForm: ({ email, hasActiveSubscription }: { email: string; hasActiveSubscription: boolean }) => (
    <div data-testid="delete-account-form" data-email={email} data-active={String(hasActiveSubscription)} />
  ),
}));
vi.mock("@/features/push/components/notification-settings-card", () => ({
  NotificationSettingsCard: () => <div data-testid="notification-settings" />,
}));
vi.mock("@/features/subscriptions/components/subscription-settings", () => ({
  SubscriptionSettings: ({ plan }: { plan: string }) => <div data-testid="subscription-settings" data-plan={plan} />,
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

import { AccountSettingsRoute } from "./account-routes";

function CurrentLocation() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

describe("Vite account settings route", () => {
  beforeEach(() => {
    useAuthSessionMock.mockReset();
    useSubscriptionMock.mockReset();
  });

  it("renders the authenticated account settings sections from the shared route", () => {
    useAuthSessionMock.mockReturnValue({
      user: { id: "user-1", email: "user@example.com", profile: { onboardingCompleted: true } },
      isSessionReady: true,
    });
    useSubscriptionMock.mockReturnValue({ entitlements: { effectivePlan: "basic" } });

    render(
      <MemoryRouter initialEntries={["/account/settings"]}>
        <Routes>
          <Route path="/account/settings" element={<AccountSettingsRoute />} />
          <Route path="/register" element={<CurrentLocation />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("account-settings-form")).toBeInTheDocument();
    expect(screen.getByTestId("notification-settings")).toBeInTheDocument();
    expect(screen.getByTestId("subscription-settings")).toHaveAttribute("data-plan", "basic");
    expect(screen.getByTestId("delete-account-form")).toHaveAttribute("data-email", "user@example.com");
    expect(screen.getByTestId("delete-account-form")).toHaveAttribute("data-active", "true");
    expect(screen.getByRole("link", { name: "auth.updatePassword.title" })).toHaveAttribute(
      "href",
      "/account/update-password",
    );
  });

  it("keeps account settings visible and reports missing entitlement data", () => {
    useAuthSessionMock.mockReturnValue({
      user: { id: "user-1", email: "user@example.com", profile: { onboardingCompleted: true } },
      isSessionReady: true,
    });
    useSubscriptionMock.mockReturnValue({ entitlements: null });

    render(
      <MemoryRouter initialEntries={["/account/settings"]}>
        <Routes><Route path="/account/settings" element={<AccountSettingsRoute />} /></Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("account-settings-form")).toBeInTheDocument();
    expect(screen.getByTestId("notification-settings")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("pricing.error.loadFailed");
    expect(screen.queryByTestId("delete-account-form")).not.toBeInTheDocument();
  });

  it("preserves the protected settings destination when a guest is routed to registration", () => {
    useAuthSessionMock.mockReturnValue({ user: null, isSessionReady: true });

    render(
      <MemoryRouter initialEntries={["/account/settings"]}>
        <Routes>
          <Route path="/account/settings" element={<AccountSettingsRoute />} />
          <Route path="/register" element={<CurrentLocation />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("location")).toHaveTextContent("/register?next=%2Faccount%2Fsettings");
    expect(screen.queryByTestId("account-settings-form")).not.toBeInTheDocument();
  });
});
