import { act, render, waitFor } from "@testing-library/react";
import { GameStartSplash } from "@/features/games/components/game-start-splash";

vi.mock("@/features/games/game-launch-transition", () => ({
  GAME_LAUNCH_COLORS: { memory: "#2563eb" },
  consumeHandledGameLaunch: () => true,
  consumePendingGameLaunch: vi.fn(),
  hasPendingGameLaunch: () => false,
}));

vi.mock("@/i18n/locale-provider", () => ({
  useLocale: () => ({ locale: "en" }),
  useT: () => (key: string) => key,
}));

vi.mock("@/lib/super-water", () => ({
  canUseSuperWater: () => false,
  formatSuperWaterText: (_locale: string, text: string) => text,
}));

describe("GameStartSplash handled launch", () => {
  it("starts the game only after the global launch cover is removed", async () => {
    const cover = document.createElement("div");
    cover.setAttribute("data-game-launch-cover", "");
    document.body.append(cover);

    const onComplete = vi.fn();
    const onExited = vi.fn();
    const view = render(
      <GameStartSplash
        game="memory"
        level={1}
        tier="A1"
        onComplete={onComplete}
        onExited={onExited}
      />,
    );

    await act(async () => {
      await new Promise((resolve) => window.requestAnimationFrame(() => resolve(undefined)));
      await new Promise((resolve) => window.requestAnimationFrame(() => resolve(undefined)));
    });

    expect(onComplete).not.toHaveBeenCalled();
    expect(onExited).not.toHaveBeenCalled();

    await act(async () => cover.remove());

    await waitFor(() => {
      expect(onComplete).toHaveBeenCalledTimes(1);
      expect(onExited).toHaveBeenCalledTimes(1);
    });

    view.unmount();
  });
});
