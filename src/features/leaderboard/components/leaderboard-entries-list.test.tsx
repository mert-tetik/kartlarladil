import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LeaderboardEntriesList } from "@/features/leaderboard/components/leaderboard-entries-list";
import { LocaleProvider } from "@/i18n/locale-provider";
import type { LeaderboardPayload } from "@/features/leaderboard/leaderboard-types";

const hiddenLeaderboard: LeaderboardPayload = {
  mode: "points",
  viewer: {
    userId: "viewer",
    position: 0,
    pointsPosition: 0,
    streakPosition: 0,
    medalsPosition: 0,
    displayName: "",
    totalPoints: 0,
    streak: 0,
    medals: 0,
    leaderboardVisible: false,
  },
  entries: [],
  canViewLeaderboard: false,
};

describe("LeaderboardEntriesList", () => {
  it("renders the disabled leaderboard title and description in black", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <LeaderboardEntriesList
          data={hiddenLeaderboard}
          mode="points"
          loading={false}
          error=""
        />
      </LocaleProvider>,
    );

    expect(screen.getByText("Leaderboard açık degil")).toHaveClass("text-black");
    expect(screen.getByText("Katılmak ve görebilmek için leaderboard izni ver.")).toHaveClass(
      "text-black",
    );
  });
});
