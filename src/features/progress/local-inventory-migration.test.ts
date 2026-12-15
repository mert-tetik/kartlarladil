import { describe, expect, it } from "vitest";
import { shouldMigrateLocalInventoryOnAccountReady } from "@/features/progress/local-inventory-migration";

describe("shouldMigrateLocalInventoryOnAccountReady", () => {
  it("migrates a guest's local cards on first sign-in", () => {
    expect(shouldMigrateLocalInventoryOnAccountReady({
      userId: "user-1",
      ownerUserId: null,
      localCardCount: 2,
      migrationCompleted: false,
    })).toBe(true);
  });

  it("still merges guest cards if this account had been migrated before", () => {
    expect(shouldMigrateLocalInventoryOnAccountReady({
      userId: "user-1",
      ownerUserId: null,
      localCardCount: 2,
      migrationCompleted: true,
    })).toBe(true);
  });

  it("does not re-migrate an already-associated account inventory", () => {
    expect(shouldMigrateLocalInventoryOnAccountReady({
      userId: "user-1",
      ownerUserId: "user-1",
      localCardCount: 2,
      migrationCompleted: true,
    })).toBe(false);
  });

  it("does not issue an empty migration", () => {
    expect(shouldMigrateLocalInventoryOnAccountReady({
      userId: "user-1",
      ownerUserId: null,
      localCardCount: 0,
      migrationCompleted: false,
    })).toBe(false);
  });
});
