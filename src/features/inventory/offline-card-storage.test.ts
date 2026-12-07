import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  listOfflineInventorySnapshot,
  listOfflineGeneratedDrafts,
  listOfflineSavedNotes,
  removeOfflineGeneratedDraft,
  removeOfflineSavedNote,
  saveOfflineInventorySnapshot,
  saveOfflineGeneratedDraft,
} from "@/features/inventory/offline-card-storage";
import type { OfflineInventoryEntry } from "@/features/inventory/offline-inventory-snapshot";

describe("offline note and generated-card removal", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("indexedDB", { open: vi.fn(() => { throw new Error("indexeddb_unavailable"); }) });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps dismissed records hidden when IndexedDB cannot open", async () => {
    await Promise.all([
      removeOfflineSavedNote("guest", "saved-note-123"),
      removeOfflineGeneratedDraft("guest", "generated-draft-123"),
    ]);

    await expect(listOfflineSavedNotes("guest")).resolves.toEqual([]);
    await expect(listOfflineGeneratedDrafts("guest")).resolves.toEqual([]);
    expect(localStorage.getItem("foxiesdeck-offline-v1:dismissed:notes:guest")).toContain("saved-note-123");
    expect(localStorage.getItem("foxiesdeck-offline-v1:dismissed:drafts:guest")).toContain("generated-draft-123");
  });

  it("removes localStorage fallback copies immediately without waiting for IndexedDB", async () => {
    localStorage.setItem("foxiesdeck-offline-v1:fallback:notes:guest", JSON.stringify([{
      key: "guest:saved-note-456",
      profileId: "guest",
      note: { id: "saved-note-456", text: "offline word", targetLanguage: "en", nativeLocale: "tr" },
    }]));

    await removeOfflineSavedNote("guest", "saved-note-456");

    await expect(listOfflineSavedNotes("guest")).resolves.toEqual([]);
    expect(JSON.parse(localStorage.getItem("foxiesdeck-offline-v1:fallback:notes:guest") ?? "[]")).toEqual([]);
  });

  it("ignores a malformed stored draft without deleting the user's offline record", async () => {
    const key = "foxiesdeck-offline-v1:fallback:drafts:guest";
    const storedRecord = JSON.stringify([{
      key: "guest:draft-12345678",
      profileId: "guest",
      draft: {
        id: "draft-12345678",
        noteId: "note-12345678",
        sourceProfileId: "guest",
        storageProfileId: "guest",
        targetLanguage: "en",
        generated: { term: "malformed offline card" },
        createdAt: "2026-10-20T00:00:00.000Z",
        pendingAdd: true,
      },
    }]);
    localStorage.setItem(key, storedRecord);

    await expect(listOfflineGeneratedDrafts("guest")).resolves.toEqual([]);
    expect(localStorage.getItem(key)).toBe(storedRecord);
  });

  it("refuses to persist a draft that fails the generated-card schema", async () => {
    await expect(saveOfflineGeneratedDraft("guest", {
      id: "draft-12345678",
      noteId: "note-12345678",
      sourceProfileId: "guest",
      storageProfileId: "guest",
      targetLanguage: "en",
      generated: { term: "malformed offline card" } as never,
      createdAt: "2026-10-20T00:00:00.000Z",
    })).rejects.toThrow("offline_generated_card_draft_invalid");
  });

  it("keeps an offline inventory snapshot readable when IndexedDB times out and later opens", async () => {
    vi.useFakeTimers();
    const lateDatabaseClose = vi.fn();
    const pendingOpenRequests: Array<{ onsuccess: (() => void) | null }> = [];
    vi.stubGlobal("indexedDB", {
      open: vi.fn(() => {
        const request = {
          result: { close: lateDatabaseClose },
          onsuccess: null as (() => void) | null,
          onerror: null,
          onupgradeneeded: null,
        };
        pendingOpenRequests.push(request);
        return request;
      }),
    });

    const cards = [{
      inventory: { cardId: "offline-card-1" },
      card: {
        id: "offline-card-1",
        sourceKey: "de:A1:word:haus",
        language: "de",
        tier: "A1",
        termKind: "word",
        term: "Haus",
        translation: "ev",
        translations: { tr: "ev" },
        pronunciation: "",
        partOfSpeech: "noun",
        example: "Das Haus ist klein.",
      },
    }] as unknown as OfflineInventoryEntry[];

    const savePromise = saveOfflineInventorySnapshot({
      profileId: "synthetic-user",
      nativeLanguage: "tr",
      cardLanguage: "de",
      cards,
      complete: false,
    });
    await vi.advanceTimersByTimeAsync(1_500);
    await expect(savePromise).resolves.toEqual({ ok: true, storage: "localstorage" });

    const stored = JSON.parse(localStorage.getItem("foxiesdeck-offline-v1:snapshot:synthetic-user") ?? "null");
    expect(stored.cards).toHaveLength(1);
    expect(stored.cards[0].profileId).toBe("synthetic-user");
    expect(stored.cards[0].inventory.cardId).toBe("offline-card-1");

    pendingOpenRequests[0]?.onsuccess?.();
    expect(lateDatabaseClose).toHaveBeenCalledTimes(1);

    const readPromise = listOfflineInventorySnapshot("synthetic-user");
    await vi.advanceTimersByTimeAsync(1_500);
    await expect(readPromise).resolves.toEqual(cards);

    const otherProfileRead = listOfflineInventorySnapshot("other-synthetic-user");
    await vi.advanceTimersByTimeAsync(1_500);
    await expect(otherProfileRead).resolves.toBeNull();
    expect(pendingOpenRequests).toHaveLength(3);
  });
});
