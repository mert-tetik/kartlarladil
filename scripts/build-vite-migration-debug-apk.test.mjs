import { describe, expect, it } from "vitest";
import path from "node:path";
import { resolveMigrationBuildOptions } from "./build-vite-migration-debug-apk.mjs";

describe("isolated Vite migration APK build options", () => {
  const root = path.join("C:", "workspace", "foxiesdeck");
  const systemTempDirectory = path.join("C:", "Users", "test", "AppData", "Local", "Temp");

  it("keeps the established isolated package suffix and workspace artifact location by default", () => {
    expect(resolveMigrationBuildOptions({ environment: {}, root, systemTempDirectory })).toEqual({
      packageSuffix: ".vitefull",
      tempRoot: systemTempDirectory,
      outputDirectory: path.join(root, ".android-migration-artifacts"),
    });
  });

  it("allows a distinct isolated package plus caller-selected temp and artifact roots", () => {
    expect(resolveMigrationBuildOptions({
      environment: {
        FOXIESDECK_MIGRATION_DEBUG_PACKAGE_SUFFIX: ".vitefullqa",
        FOXIESDECK_MIGRATION_TMP_ROOT: path.join("D:", "FoxiesDeckBuild", "tmp"),
        FOXIESDECK_MIGRATION_OUTPUT_DIR: path.join("D:", "FoxiesDeckBuild", "artifacts"),
      },
      root,
      systemTempDirectory,
    })).toEqual({
      packageSuffix: ".vitefullqa",
      tempRoot: path.join("D:", "FoxiesDeckBuild", "tmp"),
      outputDirectory: path.join("D:", "FoxiesDeckBuild", "artifacts"),
    });
  });

  it.each(["", "vitefullqa", ".vitefull/qa", ".bad-segment", ".9invalid"]) (
    "rejects unsafe Android package suffix %s",
    (packageSuffix) => {
      expect(() => resolveMigrationBuildOptions({
        environment: { FOXIESDECK_MIGRATION_DEBUG_PACKAGE_SUFFIX: packageSuffix },
        root,
        systemTempDirectory,
      })).toThrow(/PACKAGE_SUFFIX/u);
    },
  );

  it("rejects a filesystem root as artifact output", () => {
    expect(() => resolveMigrationBuildOptions({
      environment: { FOXIESDECK_MIGRATION_OUTPUT_DIR: "C:\\" },
      root,
      systemTempDirectory,
    })).toThrow(/filesystem root/u);
  });
});
