import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const imageTranslationPost = vi.hoisted(() => vi.fn(async () => Response.json({ success: true, data: { totalCount: 3 } })));
const nativeAuthPost = vi.hoisted(() => vi.fn(async () => Response.json({ nextPath: "/" })));
const nativeProfilePost = vi.hoisted(() => vi.fn(async () => Response.json({ status: "success" })));

vi.mock("@/app/api/native-entry/image-translations/route", () => ({
  POST: imageTranslationPost,
}));

vi.mock("@/app/api/native-auth/route", () => ({
  POST: nativeAuthPost,
}));

vi.mock("@/app/api/native-entry/profile/route", () => ({
  POST: nativeProfilePost,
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

  it("routes the Vite password-auth contract through the versioned mobile API", async () => {
    const request = new NextRequest("https://www.foxiesdeck.com/api/mobile/v1/auth", {
      method: "POST",
      body: JSON.stringify({ mode: "login" }),
    });
    const response = await POST(request, { params: Promise.resolve({ path: ["auth"] }) });

    expect(nativeAuthPost).toHaveBeenCalledOnce();
    expect(nativeAuthPost).toHaveBeenCalledWith(request);
    expect(response.headers.get("X-FoxiesDeck-API-Version")).toBe("1");
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    expect(await response.json()).toEqual({ nextPath: "/" });
  });

  it("routes profile preference updates through the versioned API without changing the shared handler contract", async () => {
    const request = new NextRequest("https://www.foxiesdeck.com/api/mobile/v1/profile", {
      method: "POST",
      body: JSON.stringify({ field: "preferred_language_code", value: "fr" }),
    });
    const response = await POST(request, { params: Promise.resolve({ path: ["profile"] }) });

    expect(nativeProfilePost).toHaveBeenCalledOnce();
    expect(nativeProfilePost).toHaveBeenCalledWith(request);
    expect(response.headers.get("X-FoxiesDeck-API-Version")).toBe("1");
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    expect(await response.json()).toEqual({ status: "success" });
  });
});
