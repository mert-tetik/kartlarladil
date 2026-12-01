import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LeaderboardConsentDialog } from "@/features/leaderboard/components/leaderboard-consent-dialog";
import { LocaleProvider } from "@/i18n/locale-provider";

describe("LeaderboardConsentDialog", () => {
  it("centers the brand-colored dialog and styles its rounded Super Water actions", () => {
    render(
      <LocaleProvider initialLocale="en">
        <LeaderboardConsentDialog
          open
          busy={false}
          onClose={vi.fn()}
          onConfirm={vi.fn()}
        />
      </LocaleProvider>,
    );

    const dialog = screen.getByRole("dialog", { name: "Join the leaderboard?" });
    const overlay = dialog.parentElement;
    const joinButton = screen.getByRole("button", { name: "Join leaderboard" });
    const cancelButton = screen.getByRole("button", { name: "Not now" });

    expect(overlay).toHaveClass("items-center", "justify-center");
    expect(overlay).not.toHaveClass("items-end");
    expect(overlay).toHaveStyle({ transformOrigin: "50% 50%" });
    expect(dialog).toHaveClass("rounded-3xl", "bg-brand");
    expect(screen.getByText("If you join, your display name and score will appear publicly on the leaderboard.")).toHaveClass(
      "text-brand-foreground",
    );
    expect(joinButton).toHaveClass("rounded-full", "bg-white", "text-brand");
    expect(joinButton.querySelector(".font-super-water")).toHaveTextContent("Join leaderboard");
    expect(cancelButton).toHaveClass("rounded-full");
  });
});
