import { describe, expect, it } from "vitest";
import {
  ANDROID_VERSION_CODE_HEADER,
  ANDROID_VITE_CLIENT_HEADER,
  checkMobileClientCompatibility,
  getMinimumAndroidVersionCode,
  MIN_ANDROID_VERSION_CODE_ENV,
} from "./mobile-api-compatibility";

describe("mobile API client compatibility policy", () => {
  it("keeps existing clients compatible when no minimum is configured", () => {
    const request = new Request("https://www.foxiesdeck.com/api/mobile/v1/bootstrap");
    expect(checkMobileClientCompatibility(request, {})).toEqual({
      status: "compatible",
      minimumVersionCode: 0,
    });
  });

  it("does not block legacy clients that do not send an app version", () => {
    const request = new Request("https://www.foxiesdeck.com/api/mobile/v1/bootstrap", {
      headers: { [ANDROID_VITE_CLIENT_HEADER]: "android-vite" },
    });
    expect(checkMobileClientCompatibility(request, { [MIN_ANDROID_VERSION_CODE_ENV]: "250" })).toEqual({
      status: "compatible",
      minimumVersionCode: 250,
    });
  });

  it("requires an update only for a known Android Vite build below the explicit minimum", () => {
    const request = new Request("https://www.foxiesdeck.com/api/mobile/v1/bootstrap", {
      headers: {
        [ANDROID_VITE_CLIENT_HEADER]: "android-vite",
        [ANDROID_VERSION_CODE_HEADER]: "249",
      },
    });
    expect(checkMobileClientCompatibility(request, { [MIN_ANDROID_VERSION_CODE_ENV]: "250" })).toEqual({
      status: "update_required",
      minimumVersionCode: 250,
      currentVersionCode: 249,
    });
  });

  it("accepts the minimum version and newer versions", () => {
    const request = new Request("https://www.foxiesdeck.com/api/mobile/v1/bootstrap", {
      headers: {
        [ANDROID_VITE_CLIENT_HEADER]: "android-vite",
        [ANDROID_VERSION_CODE_HEADER]: "250",
      },
    });
    expect(checkMobileClientCompatibility(request, { [MIN_ANDROID_VERSION_CODE_ENV]: "250" }).status)
      .toBe("compatible");
  });

  it("rejects malformed policy and client versions rather than guessing", () => {
    expect(getMinimumAndroidVersionCode({ [MIN_ANDROID_VERSION_CODE_ENV]: "latest" })).toBeNull();
    const request = new Request("https://www.foxiesdeck.com/api/mobile/v1/bootstrap", {
      headers: {
        [ANDROID_VITE_CLIENT_HEADER]: "android-vite",
        [ANDROID_VERSION_CODE_HEADER]: "latest",
      },
    });
    expect(checkMobileClientCompatibility(request, { [MIN_ANDROID_VERSION_CODE_ENV]: "250" }).status)
      .toBe("invalid_client_version");
  });
});
