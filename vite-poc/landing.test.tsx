import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const authSession = vi.hoisted(() => ({
  user: null as null | { profile: { onboardingCompleted: boolean } },
  isSessionReady: true,
}));

vi.mock("@/features/auth/auth-client", () => ({
  useAuthSession: () => authSession,
}));

vi.mock("./authenticated-app", () => ({
  VitePocAuthenticatedApp: () => <div data-testid="real-landing-dashboard" />,
}));

import { VitePocLanding } from "./landing";

describe("VitePocLanding", () => {
  beforeEach(() => {
    authSession.user = null;
    authSession.isSessionReady = true;
  });

  it("does not mount the landing dashboard while the first-use auth flow is active", () => {
    const { container } = render(<VitePocLanding />);

    expect(container).toBeEmptyDOMElement();
  });

  it("waits for session restoration before choosing the authenticated landing", () => {
    authSession.isSessionReady = false;
    authSession.user = { profile: { onboardingCompleted: true } };

    const { container } = render(<VitePocLanding />);

    expect(container).toBeEmptyDOMElement();
  });

  it("loads the real landing only after an onboarded session is ready", async () => {
    authSession.user = { profile: { onboardingCompleted: true } };

    render(<VitePocLanding />);

    await waitFor(() => expect(screen.getByTestId("real-landing-dashboard")).toBeInTheDocument());
  });

  it("keeps the landing hidden until onboarding is complete", () => {
    authSession.user = { profile: { onboardingCompleted: false } };

    const { container } = render(<VitePocLanding />);

    expect(container).toBeEmptyDOMElement();
  });
});
