import { afterEach, describe, expect, it, vi } from "vitest";
import { listUserMissionsAction, syncMissionProgressAction } from "./mission-actions";

describe("Vite mission API adapter", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends the local best game levels through the versioned API and shared list operation", async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) =>
      new Response(JSON.stringify({ status: "success", missions: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const snapshot = {
      totalCards: 12,
      learnedCards: 4,
      bestMemoryLevel: 7,
      bestWordChallengeLevel: 3,
      bestWordMatchLevel: 11,
      practicedCharacterIds: new Set<string>(),
    };

    await expect(listUserMissionsAction(snapshot)).resolves.toEqual({ status: "success", missions: [] });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/mobile/v1/missions");
    expect(JSON.parse(String(init?.body))).toEqual({
      operation: "list",
      gameLevels: {
        bestMemoryLevel: 7,
        bestWordChallengeLevel: 3,
        bestWordMatchLevel: 11,
      },
    });
    expect(new Headers(init?.headers).get("X-FoxiesDeck-API-Version")).toBe("1");
    expect(init?.credentials).toBe("same-origin");
  });

  it("uses the same progress payload for best-effort game-completion sync", async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) =>
      new Response(JSON.stringify({ status: "success", missions: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const snapshot = {
      totalCards: 0,
      learnedCards: 0,
      bestMemoryLevel: 2,
      bestWordChallengeLevel: 0,
      bestWordMatchLevel: 0,
      practicedCharacterIds: new Set<string>(),
    };

    await expect(syncMissionProgressAction(snapshot)).resolves.toEqual({ status: "success" });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      operation: "list",
      gameLevels: {
        bestMemoryLevel: 2,
        bestWordChallengeLevel: 0,
        bestWordMatchLevel: 0,
      },
    });
  });
});
