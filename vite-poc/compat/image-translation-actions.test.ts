import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deleteImageTextTranslationAction,
  getImageTextTranslationCountAction,
  getImageTextTranslationUsageAction,
  listImageTextTranslationsAction,
  saveImageTextTranslationAction,
} from "./image-translation-actions";

describe("Vite image translation action adapters", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("routes every operation through the same-origin versioned API", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify({ success: true, data: {} }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await getImageTextTranslationCountAction();
    await getImageTextTranslationUsageAction();
    await listImageTextTranslationsAction();
    await saveImageTextTranslationAction({
      sourceLanguage: "en",
      nativeLocale: "tr",
      sentences: [{ source: "hello", translation: "merhaba", separators: [] }],
    });
    await deleteImageTextTranslationAction("a3f32bda-327e-4dd0-9c65-46bdcdd3f1f6");

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual(
      Array(5).fill("/api/mobile/v1/image-translations"),
    );
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).action)).toEqual([
      "count", "usage", "list", "save", "delete",
    ]);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init).toMatchObject({ method: "POST", credentials: "same-origin", cache: "no-store" });
    }
  });

  it("fails closed with the established action error when the API is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));

    await expect(getImageTextTranslationUsageAction()).resolves.toEqual({
      success: false,
      error: "database_error",
    });
  });
});
