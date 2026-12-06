import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const imageTranslationPost = vi.hoisted(() => vi.fn(async () => Response.json({ success: true, data: { totalCount: 3 } })));

vi.mock("@/app/api/native-entry/image-translations/route", () => ({
  POST: imageTranslationPost,
}));

import { POST } from "./route";

describe("mobile v1 API dispatcher", () => {
  beforeEach(() => vi.clearAllMocks());

  it("dispatches image-translation actions to the shared handler with version and privacy headers", async () => {
    const request = new NextRequest("https://www.foxiesdeck.com/api/mobile/v1/image-translations", {
      method: "POST",
      body: JSON.stringify({ action: "count" }),
    });
    const response = await POST(request, { params: Promise.resolve({ path: ["image-translations"] }) });

    expect(imageTranslationPost).toHaveBeenCalledOnce();
    expect(response.headers.get("X-FoxiesDeck-API-Version")).toBe("1");
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    expect(await response.json()).toEqual({ success: true, data: { totalCount: 3 } });
  });

  it("fails closed for an unknown endpoint and still identifies the API version", async () => {
    const request = new NextRequest("https://www.foxiesdeck.com/api/mobile/v1/not-a-real-feature", { method: "POST" });
    const response = await POST(request, { params: Promise.resolve({ path: ["not-a-real-feature"] }) });

    expect(response.status).toBe(404);
    expect(response.headers.get("X-FoxiesDeck-API-Version")).toBe("1");
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    expect(await response.json()).toMatchObject({ status: "error", errorCode: "endpoint_not_found" });
  });
});
