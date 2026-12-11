import { describe, expect, it } from "vitest";
import { getMobileClientHeaders } from "./mobile-client-version";

describe("mobile client version headers", () => {
  it("adds a numeric app version only when the build supplies one", () => {
    expect(getMobileClientHeaders("314")).toEqual({
      "X-FoxiesDeck-Client": "android-vite",
      "X-FoxiesDeck-API-Version": "1",
      "X-FoxiesDeck-App-Version-Code": "314",
    });
    expect(getMobileClientHeaders("not-a-version")).toEqual({
      "X-FoxiesDeck-Client": "android-vite",
      "X-FoxiesDeck-API-Version": "1",
    });
  });
});
