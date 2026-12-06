import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, Route, RouterProvider, useLocation } from "react-router";
import { describe, expect, it } from "vitest";
import { useRouter } from "./navigation";

function LoginRoute() {
  const router = useRouter();
  return <button onClick={() => router.push("/card-draw?language=tr")}>Go to cards</button>;
}

function CurrentRoute() {
  const location = useLocation();
  return <output data-testid="current-route">{`${location.pathname}${location.search}`}</output>;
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
});
