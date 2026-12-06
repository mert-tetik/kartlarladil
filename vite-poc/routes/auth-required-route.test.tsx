import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { useAuthSessionMock } = vi.hoisted(() => ({
  useAuthSessionMock: vi.fn(),
}));

vi.mock("@/features/auth/auth-client", () => ({
  useAuthSession: useAuthSessionMock,
}));

import { AuthRequiredRoute } from "./auth-required-route";

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

describe("AuthRequiredRoute", () => {
  beforeEach(() => {
    useAuthSessionMock.mockReset();
  });

  it("does not render protected content before the persisted session is resolved", () => {
    useAuthSessionMock.mockReturnValue({ user: null, isSessionReady: false });

    render(
      <MemoryRouter initialEntries={["/my-cards"]}>
        <AuthRequiredRoute><p>Private inventory</p></AuthRequiredRoute>
      </MemoryRouter>,
    );

    expect(screen.queryByText("Private inventory")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("routes a guest to local registration and preserves the requested path", () => {
    useAuthSessionMock.mockReturnValue({ user: null, isSessionReady: true });

    render(
      <MemoryRouter initialEntries={["/my-cards?filter=learned"]}>
        <Routes>
          <Route path="/my-cards" element={<AuthRequiredRoute><p>Private inventory</p></AuthRequiredRoute>} />
          <Route path="/register" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText("Private inventory")).not.toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/register?next=%2Fmy-cards%3Ffilter%3Dlearned");
  });

  it("renders protected content for a restored user", () => {
    useAuthSessionMock.mockReturnValue({
      user: { id: "user-1", email: "user@example.com", profile: { onboardingCompleted: true } },
      isSessionReady: true,
    });

    render(
      <MemoryRouter initialEntries={["/my-cards"]}>
        <AuthRequiredRoute><p>Private inventory</p></AuthRequiredRoute>
      </MemoryRouter>,
    );

    expect(screen.getByText("Private inventory")).toBeInTheDocument();
  });
});
