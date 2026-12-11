import { describe, expect, it } from "vitest";
import { bumpPatchVersion, resolveReleaseVersion } from "./build-vite-migration-release-aab.mjs";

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
