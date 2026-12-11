import { describe, expect, it, vi } from "vitest";
import {
  getClientUpdateRequirement,
  reportClientUpdateRequired,
  subscribeToClientUpdateRequirement,
} from "./client-update-required";

describe("client update requirement state", () => {
  it("publishes a valid server-enforced minimum exactly once per changed policy", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToClientUpdateRequirement(listener);

    expect(reportClientUpdateRequired({ currentVersionCode: 204, minimumVersionCode: 205 })).toBe(true);
    expect(getClientUpdateRequirement()).toEqual({ currentVersionCode: 204, minimumVersionCode: 205 });
    expect(reportClientUpdateRequired({ currentVersionCode: 204, minimumVersionCode: 205 })).toBe(true);
    expect(listener).toHaveBeenCalledOnce();

    unsubscribe();
  });

  it("ignores malformed or non-blocking policies", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToClientUpdateRequirement(listener);

    expect(reportClientUpdateRequired({ currentVersionCode: 205, minimumVersionCode: 205 })).toBe(false);
    expect(reportClientUpdateRequired({ currentVersionCode: -1, minimumVersionCode: 206 })).toBe(false);
    expect(reportClientUpdateRequired({ currentVersionCode: 1.2, minimumVersionCode: 206 })).toBe(false);
    expect(listener).not.toHaveBeenCalled();

    unsubscribe();
  });
});
