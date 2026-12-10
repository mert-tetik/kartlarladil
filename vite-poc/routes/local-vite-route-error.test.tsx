import { render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalViteRouteErrorBoundary } from "./local-vite-route-error";

describe("LocalViteRouteErrorBoundary", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("replaces a failed lazy route with a local retry screen and logs no error details", async () => {
    const retry = vi.fn();
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const router = createMemoryRouter([
      {
        path: "/",
        element: <Outlet />,
        errorElement: <LocalViteRouteErrorBoundary onRetry={retry} />,
        children: [
          {
            path: "broken",
            lazy: async () => {
              throw new Error("synthetic chunk failure with private detail");
            },
          },
        ],
      },
    ], { initialEntries: ["/broken"] });

    render(<RouterProvider router={router} />);

    expect(await screen.findByRole("alert")).toHaveAttribute("data-local-vite-route-error");
    expect(screen.getByRole("heading", { name: "This screen could not be loaded" })).toBeInTheDocument();
    expect(screen.getByText(/saved data has not been changed/u)).toBeInTheDocument();
    expect(screen.queryByText(/private detail/u)).not.toBeInTheDocument();

    screen.getByRole("button", { name: "Retry" }).click();
    expect(retry).toHaveBeenCalledOnce();
    await waitFor(() => expect(errorLog).toHaveBeenCalledWith(
      "[FoxiesDeck Android] Local route failed; remote UI fallback is disabled.",
      { path: "/broken", kind: "runtime_error" },
    ));
  });
});
