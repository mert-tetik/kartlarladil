import { describe, expect, it } from "vitest";
import {
  bumpPatchVersion,
  containsQaMockPayload,
  resolveReleaseVersion,
} from "./build-vite-migration-release-aab.mjs";

describe("Vite production release versioning", () => {
  it("increments a numeric patch component", () => {
    expect(bumpPatchVersion("4.3.90")).toBe("4.3.91");
  });

  it("increments from the highest source or generated Gradle version", () => {
    expect(resolveReleaseVersion({
      manifest: { appVersionCode: 204, appVersionName: "4.3.90" },
      gradleText: 'defaultConfig { versionCode 205 versionName "4.3.90" }',
      environment: {},
    })).toEqual({ versionCode: 206, versionName: "4.3.91", previousMaximum: 205 });
  });

  it("requires any explicit release code to exceed existing metadata", () => {
    expect(() => resolveReleaseVersion({
      manifest: { appVersionCode: 204, appVersionName: "4.3.90" },
      gradleText: "versionCode 205",
      environment: { FOXIESDECK_VITE_RELEASE_VERSION_CODE: "205" },
    })).toThrow(/greater than the current version/u);
  });
});

describe("production Vite QA-mock guard", () => {
  it("allows the inert invalid-origin sentinel used only by safe path parsing", () => {
    expect(containsQaMockPayload('new URL(path, "https://foxiesdeck.invalid")')).toBe(false);
  });

  it("rejects a synthetic Supabase endpoint or publishable key", () => {
    expect(containsQaMockPayload('const config={url:"https://foxiesdeck.invalid",publishableKey:"x"}')).toBe(true);
    expect(containsQaMockPayload('publishableKey:"synthetic-only-not-a-real-key"')).toBe(true);
  });

  it("rejects direct requests to the synthetic API origin", () => {
    expect(containsQaMockPayload('fetch("https://foxiesdeck.invalid/auth/v1/user")')).toBe(true);
  });
});
