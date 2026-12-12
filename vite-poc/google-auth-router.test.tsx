import { act, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeGoogleAuthCallback } from "@/features/auth/components/native-google-auth-callback";
import { MobileBackNavigation } from "@/components/mobile-back-navigation";
import { navigateWithinPoc, registerLocalNavigator } from "./compat/http";

const exchangeCodeForSession = vi.fn();

vi.mock("next/navigation", async () => import("./next-compat/navigation"));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({ auth: { exchangeCodeForSession } }),
}));
vi.mock("@/i18n/locale-provider", () => ({
  useT: () => (key: string) => key,
}));

function CallbackRoute() {
  return <><div data-testid="verification-route" /><NativeGoogleAuthCallback navigateWithinApp={navigateWithinPoc} /></>;
}

function LandingRoute() {
  const location = useLocation();
  return <>
    <MobileBackNavigation />
    <output data-testid="landing-route">{`${location.pathname}${location.search}`}</output>
  </>;
}

describe("packaged Google auth router handoff", () => {
  beforeEach(() => {
    exchangeCodeForSession.mockReset();
    window.sessionStorage.clear();
    delete window.__foxiesdeckNativeGoogleAuthQueue;
  });

  afterEach(() => registerLocalNavigator(null));

  it("uses the same local route replacement as email login and opens the tutorial landing", async () => {
    const callbackUrl = "/_vite-poc/native-launch?nativeAuthCode=oauth-code&nativeAuthNext=%2F%3FmobileTutorial%3D1";
    window.history.replaceState({}, "", callbackUrl);
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const router = createMemoryRouter([
      { path: "/native-launch", element: <CallbackRoute /> },
      { path: "/", element: <LandingRoute /> },
    ], { basename: "/_vite-poc", initialEntries: [callbackUrl] });
    registerLocalNavigator((path, options) => { void router.navigate(path, options); });

    render(<RouterProvider router={router} />);

    await waitFor(() => expect(screen.getByTestId("landing-route")).toHaveTextContent("/?mobileTutorial=1"));
    expect(screen.queryByTestId("verification-route")).not.toBeInTheDocument();
    expect(exchangeCodeForSession).toHaveBeenCalledOnce();
    expect(window.__foxiesDeckHandleAndroidBack?.()).toBe(false);
  });

  it("updates the already-open landing when Android delivers Google auth to the existing WebView", async () => {
    window.history.replaceState({}, "", "/_vite-poc/");
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const router = createMemoryRouter([
      { path: "/", element: <><NativeGoogleAuthCallback navigateWithinApp={navigateWithinPoc} /><LandingRoute /></> },
    ], { basename: "/_vite-poc", initialEntries: ["/_vite-poc/"] });
    registerLocalNavigator((path, options) => { void router.navigate(path, options); });

    render(<RouterProvider router={router} />);
    await waitFor(() => expect(window.FoxiesDeckNativeGoogleAuthCallback).toBeTypeOf("function"));

    await act(async () => {
      window.__foxiesdeckNativeGoogleAuthQueue = [{ code: "returning-oauth-code", next: "/?mobileTutorial=1" }];
      window.FoxiesDeckNativeGoogleAuthCallback?.();
    });

    await waitFor(() => expect(screen.getByTestId("landing-route")).toHaveTextContent("/?mobileTutorial=1"));
    expect(exchangeCodeForSession).toHaveBeenCalledWith("returning-oauth-code");
    expect(window.__foxiesDeckHandleAndroidBack?.()).toBe(false);
  });
});
