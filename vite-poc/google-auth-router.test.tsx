import { act, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NativeGoogleAuthCallback } from "@/features/auth/components/native-google-auth-callback";
import { MobileBackNavigation } from "@/components/mobile-back-navigation";

const exchangeCodeForSession = vi.fn();

vi.mock("next/navigation", async () => import("./next-compat/navigation"));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({ auth: { exchangeCodeForSession } }),
}));
vi.mock("@/i18n/locale-provider", () => ({
  useT: () => (key: string) => key,
}));

function CallbackRoute({ replaceDocument }: { replaceDocument: (href: string) => void }) {
  return <><div data-testid="verification-route" /><NativeGoogleAuthCallback replaceDocument={replaceDocument} /></>;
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

  it("closes the callback route and opens the same landing tutorial route used by email login", async () => {
    const callbackUrl = "/_vite-poc/native-launch?nativeAuthCode=oauth-code&nativeAuthNext=%2F%3FmobileTutorial%3D1";
    const replaceDocument = vi.fn();
    window.history.replaceState({}, "", callbackUrl);
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const router = createMemoryRouter([
      { path: "/native-launch", element: <CallbackRoute replaceDocument={replaceDocument} /> },
      { path: "/", element: <LandingRoute /> },
    ], { basename: "/_vite-poc", initialEntries: [callbackUrl] });

    const view = render(<RouterProvider router={router} />);

    await waitFor(() => expect(replaceDocument).toHaveBeenCalledWith(
      "http://localhost:3000/_vite-poc/?mobileTutorial=1",
    ));
    expect(screen.getByTestId("verification-route")).toBeInTheDocument();
    expect(exchangeCodeForSession).toHaveBeenCalledOnce();

    view.unmount();
    window.history.replaceState({}, "", "/_vite-poc/?mobileTutorial=1");
    const landingRouter = createMemoryRouter([
      { path: "/", element: <LandingRoute /> },
    ], { basename: "/_vite-poc", initialEntries: ["/_vite-poc/?mobileTutorial=1"] });
    render(<RouterProvider router={landingRouter} />);

    expect(screen.getByTestId("landing-route")).toHaveTextContent("/?mobileTutorial=1");
    expect(window.__foxiesDeckHandleAndroidBack?.()).toBe(false);
  });

  it("updates the already-open landing when Android delivers Google auth to the existing WebView", async () => {
    const replaceDocument = vi.fn();
    window.history.replaceState({}, "", "/_vite-poc/");
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const router = createMemoryRouter([
      { path: "/", element: <><NativeGoogleAuthCallback replaceDocument={replaceDocument} /><LandingRoute /></> },
    ], { basename: "/_vite-poc", initialEntries: ["/_vite-poc/"] });

    render(<RouterProvider router={router} />);
    await waitFor(() => expect(window.FoxiesDeckNativeGoogleAuthCallback).toBeTypeOf("function"));

    await act(async () => {
      window.__foxiesdeckNativeGoogleAuthQueue = [{ code: "returning-oauth-code", next: "/?mobileTutorial=1" }];
      window.FoxiesDeckNativeGoogleAuthCallback?.();
    });

    expect(screen.getByTestId("landing-route")).toHaveTextContent("/");
    expect(replaceDocument).toHaveBeenCalledWith("http://localhost:3000/_vite-poc/?mobileTutorial=1");
    expect(exchangeCodeForSession).toHaveBeenCalledWith("returning-oauth-code");
    expect(window.__foxiesDeckHandleAndroidBack?.()).toBe(false);
  });
});
