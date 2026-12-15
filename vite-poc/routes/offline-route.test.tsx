import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it } from "vitest";
import { OfflineRoute } from "./offline-route";

describe("Vite offline route", () => {
  it.each(["/offline", "/~offline"])("returns from %s to the normal landing instead of rendering a separate offline screen", async (offlinePath) => {
    render(
      <MemoryRouter initialEntries={[offlinePath]}>
        <Routes>
          <Route path="/offline" element={<OfflineRoute />} />
          <Route path="/~offline" element={<OfflineRoute />} />
          <Route path="/" element={<main>Normal landing</main>} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByRole("main")).toHaveTextContent("Normal landing"));
    expect(screen.queryByText(/offline mode/i)).not.toBeInTheDocument();
  });
});
