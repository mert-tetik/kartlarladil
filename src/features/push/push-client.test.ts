import { describe, expect, it } from "vitest";
import { getLocalPushWorkerScope } from "@/features/push/push-client";

describe("local Vite push worker scope", () => {
  it("keeps the packaged Android worker inside the local app path", () => {
    expect(getLocalPushWorkerScope("/_vite-poc/", "https://www.foxiesdeck.com"))
      .toBe("https://www.foxiesdeck.com/_vite-poc/");
    expect(getLocalPushWorkerScope("/_vite-poc/missions", "https://www.foxiesdeck.com"))
      .toBe("https://www.foxiesdeck.com/_vite-poc/");
  });

  it("does not replace the web application's root worker", () => {
    expect(getLocalPushWorkerScope("/", "https://www.foxiesdeck.com")).toBeNull();
    expect(getLocalPushWorkerScope("/pricing", "https://www.foxiesdeck.com")).toBeNull();
  });
});
