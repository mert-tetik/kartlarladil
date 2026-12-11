import { describe, expect, it } from "vitest";
import { resolveAndroidPackageName } from "./android-app-links";

describe("Android app links", () => {
  it("accepts a valid configured application ID", () => {
    expect(resolveAndroidPackageName("com.LigidTools.Glidecore")).toBe("com.LigidTools.Glidecore");
  });

  it("falls back to the canonical application ID for empty or unsafe values", () => {
    expect(resolveAndroidPackageName(" ")).toBe("com.LigidTools.Glidecore");
    expect(resolveAndroidPackageName("com.example/redirect")).toBe("com.LigidTools.Glidecore");
    expect(resolveAndroidPackageName("https://example.com")).toBe("com.LigidTools.Glidecore");
  });
});
