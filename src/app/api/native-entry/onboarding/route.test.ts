import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({
  getCurrentAuthUser: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  saveOnboardingProfile: vi.fn(),
}));

vi.mock("@/features/auth/auth-session", () => ({ getCurrentAuthUser: mocks.getCurrentAuthUser }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));
vi.mock("@/features/auth/profile-service", () => ({ saveOnboardingProfile: mocks.saveOnboardingProfile }));

function request(body: unknown) {
  return new Request("https://www.foxiesdeck.com/api/native-entry/onboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("native onboarding API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentAuthUser.mockResolvedValue({ id: "user-1" });
    mocks.createSupabaseServerClient.mockResolvedValue({});
    mocks.saveOnboardingProfile.mockResolvedValue({ error: null });
  });

  it("delegates the same tier-aware onboarding write used by the Server Action", async () => {
    const response = await POST(request({
      uiLocale: "tr",
      learningLanguage: "de",
      preferredTier: "B1",
      profilePictureIndex: 4,
    }));

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    expect(mocks.saveOnboardingProfile).toHaveBeenCalledWith({}, "user-1", {
      preferredUiLocale: "tr",
      preferredLanguageCode: "de",
      preferredTier: "B1",
      profilePictureIndex: 4,
    });
  });

  it("accepts older versioned API payloads without overwriting the stored tier", async () => {
    const response = await POST(request({
      uiLocale: "tr",
      learningLanguage: "de",
      profilePictureIndex: 2,
    }));

    expect(response.status).toBe(200);
    expect(mocks.saveOnboardingProfile).toHaveBeenCalledWith({}, "user-1", {
      preferredUiLocale: "tr",
      preferredLanguageCode: "de",
      profilePictureIndex: 2,
    });
  });

  it("rejects invalid tiers without writing a profile", async () => {
    const response = await POST(request({
      uiLocale: "tr",
      learningLanguage: "de",
      preferredTier: "admin",
      profilePictureIndex: 2,
    }));

    expect(response.status).toBe(400);
    expect(mocks.saveOnboardingProfile).not.toHaveBeenCalled();
  });
});
