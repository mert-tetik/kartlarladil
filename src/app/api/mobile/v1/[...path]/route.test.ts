import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const imageTranslationPost = vi.hoisted(() => vi.fn(async () => Response.json({ success: true, data: { totalCount: 3 } })));
const nativeAuthPost = vi.hoisted(() => vi.fn(async () => Response.json({ nextPath: "/" })));
const nativeProfilePost = vi.hoisted(() => vi.fn(async () => Response.json({ status: "success" })));
const analyticsEventsPost = vi.hoisted(() => vi.fn(async () => Response.json({ status: "accepted" }, { status: 202 })));
const analyticsSessionsPost = vi.hoisted(() => vi.fn(async () => Response.json({ status: "accepted" }, { status: 202 })));

vi.mock("@/app/api/native-entry/image-translations/route", () => ({
  POST: imageTranslationPost,
}));

vi.mock("@/app/api/native-auth/route", () => ({
  POST: nativeAuthPost,
}));

vi.mock("@/app/api/native-entry/profile/route", () => ({
  POST: nativeProfilePost,
}));

vi.mock("@/app/api/analytics/events/route", () => ({
  POST: analyticsEventsPost,
}));

vi.mock("@/app/api/analytics/sessions/route", () => ({
  POST: analyticsSessionsPost,
}));

const fcmSubscriptionPost = vi.hoisted(() => vi.fn(async () => Response.json({ ok: true })));
const fcmSubscriptionDelete = vi.hoisted(() => vi.fn(async () => Response.json({ ok: true })));

vi.mock("@/app/api/push/fcm-subscriptions/route", () => ({
  POST: fcmSubscriptionPost,
  DELETE: fcmSubscriptionDelete,
}));

import { DELETE, POST } from "./route";

describe("mobile v1 API dispatcher", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllEnvs());

  it("dispatches image-translation actions to the shared handler with version and privacy headers", async () => {
    const request = new NextRequest("https://www.foxiesdeck.com/api/mobile/v1/image-translations", {
      method: "POST",
      body: JSON.stringify({ action: "count" }),
    });
    const response = await POST(request, { params: Promise.resolve({ path: ["image-translations"] }) });

    expect(imageTranslationPost).toHaveBeenCalledOnce();
    expect(response.headers.get("X-FoxiesDeck-API-Version")).toBe("1");
    expect(response.headers.get("X-FoxiesDeck-Min-Android-Version-Code")).toBe("0");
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

  it("keeps legacy clients compatible when an app version is missing", async () => {
    vi.stubEnv("FOXIESDECK_MIN_ANDROID_VERSION_CODE", "250");
    const request = new NextRequest("https://www.foxiesdeck.com/api/mobile/v1/image-translations", {
      method: "POST",
      headers: { "X-FoxiesDeck-Client": "android-vite" },
      body: JSON.stringify({ action: "count" }),
    });
    const response = await POST(request, { params: Promise.resolve({ path: ["image-translations"] }) });

    expect(response.status).toBe(200);
    expect(response.headers.get("X-FoxiesDeck-Min-Android-Version-Code")).toBe("250");
  });

  it("requires an update only for a known Android Vite build below the configured minimum", async () => {
    vi.stubEnv("FOXIESDECK_MIN_ANDROID_VERSION_CODE", "250");
    const request = new NextRequest("https://www.foxiesdeck.com/api/mobile/v1/image-translations", {
      method: "POST",
      headers: {
        "X-FoxiesDeck-Client": "android-vite",
        "X-FoxiesDeck-App-Version-Code": "249",
      },
      body: JSON.stringify({ action: "count" }),
    });
    const response = await POST(request, { params: Promise.resolve({ path: ["image-translations"] }) });

    expect(response.status).toBe(426);
    expect(response.headers.get("X-FoxiesDeck-API-Version")).toBe("1");
    expect(response.headers.get("X-FoxiesDeck-Min-Android-Version-Code")).toBe("250");
    expect(await response.json()).toMatchObject({
      status: "error",
      errorCode: "client_update_required",
      minimumVersionCode: 250,
      currentVersionCode: 249,
      updateUrl: "https://play.google.com/store/apps/details?id=com.LigidTools.Glidecore",
    });
    expect(imageTranslationPost).not.toHaveBeenCalled();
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

  it("preserves the auth session cookie when the password-auth response passes through the versioned API", async () => {
    nativeAuthPost.mockImplementationOnce(async () => new Response(
      JSON.stringify({ nextPath: "/card-draw" }),
      {
        headers: {
          "Content-Type": "application/json",
          "Set-Cookie": "sb-project-auth-token=synthetic-session; Path=/; HttpOnly; SameSite=Lax",
        },
      },
    ));
    const request = new NextRequest("https://www.foxiesdeck.com/api/mobile/v1/auth", {
      method: "POST",
      body: JSON.stringify({ mode: "login" }),
    });

    const response = await POST(request, { params: Promise.resolve({ path: ["auth"] }) });

    expect(response.headers.get("set-cookie")).toContain("sb-project-auth-token=synthetic-session");
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");
    expect(response.headers.get("X-FoxiesDeck-API-Version")).toBe("1");
    expect(await response.json()).toEqual({ nextPath: "/card-draw" });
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

  it("dispatches Vite analytics events through the versioned endpoint to the shared handler", async () => {
    const request = new NextRequest("https://www.foxiesdeck.com/api/mobile/v1/analytics/events", {
      method: "POST",
      body: JSON.stringify({ event_name: "app_opened", properties: { platform: "twa" } }),
    });
    const response = await POST(request, {
      params: Promise.resolve({ path: ["analytics", "events"] }),
    });

    expect(analyticsEventsPost).toHaveBeenCalledOnce();
    expect(analyticsEventsPost).toHaveBeenCalledWith(request);
    expect(response.status).toBe(202);
    expect(response.headers.get("X-FoxiesDeck-API-Version")).toBe("1");
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
  });

  it("dispatches Vite session telemetry through the versioned endpoint to the shared handler", async () => {
    const request = new NextRequest("https://www.foxiesdeck.com/api/mobile/v1/analytics/sessions", {
      method: "POST",
      body: JSON.stringify({ action: "start", session_id: "test-session", platform: "twa" }),
    });
    const response = await POST(request, {
      params: Promise.resolve({ path: ["analytics", "sessions"] }),
    });

    expect(analyticsSessionsPost).toHaveBeenCalledOnce();
    expect(analyticsSessionsPost).toHaveBeenCalledWith(request);
    expect(response.status).toBe(202);
    expect(response.headers.get("X-FoxiesDeck-API-Version")).toBe("1");
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
  });

  it("dispatches native FCM registration and removal through the versioned mobile API", async () => {
    const postRequest = new NextRequest("https://www.foxiesdeck.com/api/mobile/v1/push/fcm-subscriptions", {
      method: "POST",
      body: JSON.stringify({ token: "synthetic-fcm-registration-token" }),
    });
    const postResponse = await POST(postRequest, {
      params: Promise.resolve({ path: ["push", "fcm-subscriptions"] }),
    });
    const deleteRequest = new NextRequest("https://www.foxiesdeck.com/api/mobile/v1/push/fcm-subscriptions", {
      method: "DELETE",
      body: JSON.stringify({}),
    });
    const deleteResponse = await DELETE(deleteRequest, {
      params: Promise.resolve({ path: ["push", "fcm-subscriptions"] }),
    });

    expect(fcmSubscriptionPost).toHaveBeenCalledWith(postRequest);
    expect(fcmSubscriptionDelete).toHaveBeenCalledWith(deleteRequest);
    expect(postResponse.headers.get("X-FoxiesDeck-API-Version")).toBe("1");
    expect(deleteResponse.headers.get("X-FoxiesDeck-API-Version")).toBe("1");
    expect(postResponse.headers.get("Cache-Control")).toBe("no-store, private");
    expect(deleteResponse.headers.get("Cache-Control")).toBe("no-store, private");
  });
});
