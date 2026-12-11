import { describe, expect, it, vi } from "vitest";
import { retireLegacyServiceWorkers } from "./legacy-service-worker";

describe("retireLegacyServiceWorkers", () => {
  it("unregisters stale workers without clearing user storage", async () => {
    const first = { scope: "https://www.foxiesdeck.com/", unregister: vi.fn(async () => true) };
    const second = { scope: "https://www.foxiesdeck.com/_vite-poc/", unregister: vi.fn(async () => false) };
    const container = { getRegistrations: vi.fn(async () => [first, second]) };

    await expect(retireLegacyServiceWorkers(container, second.scope)).resolves.toBe(1);
    expect(container.getRegistrations).toHaveBeenCalledOnce();
    expect(first.unregister).toHaveBeenCalledOnce();
    expect(second.unregister).not.toHaveBeenCalled();
  });

  it("fails open when service worker APIs are unavailable", async () => {
    await expect(retireLegacyServiceWorkers(undefined)).resolves.toBe(0);
  });
});
