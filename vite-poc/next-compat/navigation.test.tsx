import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, Outlet, RouterProvider, useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { RouteTransitionProvider } from "@/components/route-transition-provider";
import Link from "./link";
import { usePathname, useRouter } from "./navigation";
import { MobileBackNavigation } from "@/components/mobile-back-navigation";

vi.mock("next/navigation", async () => import("./navigation"));

function LoginRoute() {
  const router = useRouter();
  return <button onClick={() => router.push("/card-draw?language=tr")}>Go to cards</button>;
}

function CurrentRoute() {
  const location = useLocation();
  return <output data-testid="current-route">{`${location.pathname}${location.search}`}</output>;
}

function PracticeLinkRoute() {
  return <Link href="/ai-practice">Open practice</Link>;
}

function NativeLandingRoute() {
  return <><MobileBackNavigation /><output data-testid="normalized-path">{usePathname()}</output></>;
}

describe("Next navigation compatibility adapter", () => {
  it("uses React Router for internal route transitions without a document reload", () => {
    const router = createMemoryRouter([
      { path: "/login", element: <LoginRoute /> },
      { path: "/card-draw", element: <CurrentRoute /> },
    ], { initialEntries: ["/login"] });

    render(
      <RouterProvider router={router} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Go to cards" }));

    expect(screen.getByTestId("current-route")).toHaveTextContent("/card-draw?language=tr");
  });

  it("routes a basename-prefixed app link through the global transition capture", async () => {
    const router = createMemoryRouter([
      {
        element: <RouteTransitionProvider><Outlet /></RouteTransitionProvider>,
        children: [
          { path: "/", element: <PracticeLinkRoute /> },
          { path: "/ai-practice", element: <CurrentRoute /> },
        ],
      },
    ], { basename: "/_vite-poc", initialEntries: ["/_vite-poc/"] });

    render(<RouterProvider router={router} />);

    const link = screen.getByRole("link", { name: "Open practice" });
    expect(link).toHaveAttribute("href", "/_vite-poc/ai-practice");
    fireEvent.click(link);

    expect(await screen.findByTestId("current-route")).toHaveTextContent("/ai-practice");
  });

  it("treats the packaged native-launch alias as landing for tutorial and Android Back", () => {
    const router = createMemoryRouter([
      { path: "/native-launch", element: <NativeLandingRoute /> },
      { path: "/", element: <CurrentRoute /> },
    ], { basename: "/_vite-poc", initialEntries: ["/_vite-poc/native-launch?mobileTutorial=1"] });

    render(<RouterProvider router={router} />);

    expect(screen.getByTestId("normalized-path")).toHaveTextContent("/");
    expect(window.__foxiesDeckHandleAndroidBack?.()).toBe(false);
    expect(screen.queryByTestId("current-route")).not.toBeInTheDocument();
  });
});
