import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  deleteImageTextTranslationAction: vi.fn(),
  getImageTextTranslationCountAction: vi.fn(),
  getImageTextTranslationUsageAction: vi.fn(),
  listImageTextTranslationsAction: vi.fn(),
  saveImageTextTranslationAction: vi.fn(),
}));

vi.mock("@/features/cards/image-text-translate-actions", () => actions);

import { POST } from "./route";

describe("native image translation action endpoint", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ["count", "getImageTextTranslationCountAction"],
    ["usage", "getImageTextTranslationUsageAction"],
    ["list", "listImageTextTranslationsAction"],
  ] as const)("dispatches %s to the existing server action", async (action, method) => {
    actions[method].mockResolvedValue({ success: true, data: {} });

    const response = await POST(new Request("https://www.foxiesdeck.com/api/native-entry/image-translations", {
      method: "POST",
      body: JSON.stringify({ action }),
    }));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store, private");
    expect(await response.json()).toEqual({ success: true, data: {} });
    expect(actions[method]).toHaveBeenCalledOnce();
  });

  it("forwards the validated save fields to the shared action", async () => {
    const input = {
      action: "save",
      sourceLanguage: "en",
      nativeLocale: "tr",
      sentences: [{ source: "hello", translation: "merhaba" }],
    };
    actions.saveImageTextTranslationAction.mockResolvedValue({ success: true, data: { id: "saved" } });

    const response = await POST(new Request("https://www.foxiesdeck.com/api/native-entry/image-translations", {
      method: "POST",
      body: JSON.stringify(input),
    }));

    expect(response.status).toBe(200);
    expect(actions.saveImageTextTranslationAction).toHaveBeenCalledWith({
      sourceLanguage: "en",
      nativeLocale: "tr",
      sentences: input.sentences,
    });
  });

  it("rejects unsupported or incomplete mutations without calling a server action", async () => {
    const response = await POST(new Request("https://www.foxiesdeck.com/api/native-entry/image-translations", {
      method: "POST",
      body: JSON.stringify({ action: "save", sourceLanguage: "en" }),
    }));

    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store, private");
    expect(await response.json()).toEqual({ success: false, error: "invalid_input" });
    expect(actions.saveImageTextTranslationAction).not.toHaveBeenCalled();
  });
});
