import { render } from "@testing-library/react";
import { vi } from "vitest";
import { usePathname } from "next/navigation";
import { RouteAwareShell } from "@/components/route-aware-shell";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(),
  useSearchParams: () => new URLSearchParams(),
}));

function renderWithPath(pathname: string) {
  vi.mocked(usePathname).mockReturnValue(pathname);
  return render(<RouteAwareShell>content</RouteAwareShell>);
}

describe("RouteAwareShell", () => {
  it("hides the mobile bottom nav on full-screen study routes", () => {
    renderWithPath("/learn");

    expect(document.getElementById("main-content")).toHaveAttribute("data-mobile-hide-bottom-nav", "true");
  });

  it("hides the mobile bottom nav on the leaderboard route", () => {
    renderWithPath("/leaderboard");

    expect(document.getElementById("main-content")).toHaveAttribute("data-mobile-hide-bottom-nav", "true");
  });

  it("keeps the bottom nav padding on regular routes", () => {
    renderWithPath("/card-draw");

    expect(document.getElementById("main-content")).not.toHaveAttribute("data-mobile-hide-bottom-nav");
  });

  it("keeps the bottom nav on AI Practice chat", () => {
    renderWithPath("/ai-practice/en/barista");

    expect(document.getElementById("main-content")).not.toHaveAttribute("data-mobile-hide-bottom-nav");
  });

  it("keeps the bottom nav on Ask chat", () => {
    renderWithPath("/ask/en");

    expect(document.getElementById("main-content")).not.toHaveAttribute("data-mobile-hide-bottom-nav");
  });

  it("keeps the bottom nav on AI Practice selection screens", () => {
    renderWithPath("/ai-practice/en/character");

    expect(document.getElementById("main-content")).not.toHaveAttribute("data-mobile-hide-bottom-nav");
  });

  it.each(["/profile", "/account/settings", "/account/update-password", "/contact"])(
    "reserves mobile bottom-nav space on %s",
    (pathname) => {
      renderWithPath(pathname);

      const main = document.getElementById("main-content");
      expect(main).not.toHaveAttribute("data-mobile-hide-bottom-nav");
      expect(main).toHaveClass("max-lg:pb-[var(--mobile-nav-bar-height)]");
    },
  );
});
