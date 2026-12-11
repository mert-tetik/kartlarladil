export const MOBILE_CLIENT_NAME = "android-vite";
export const MOBILE_API_VERSION = "1";

declare const __FOXIESDECK_ANDROID_VERSION_CODE__: string | undefined;

export function getMobileClientHeaders(appVersionCode = readBuildVersionCode()) {
  const normalizedVersion = appVersionCode && /^\d{1,9}$/u.test(appVersionCode)
    ? appVersionCode
    : undefined;

  return {
    "X-FoxiesDeck-Client": MOBILE_CLIENT_NAME,
    "X-FoxiesDeck-API-Version": MOBILE_API_VERSION,
    ...(normalizedVersion ? { "X-FoxiesDeck-App-Version-Code": normalizedVersion } : {}),
  };
}

function readBuildVersionCode() {
  return typeof __FOXIESDECK_ANDROID_VERSION_CODE__ === "string"
    ? __FOXIESDECK_ANDROID_VERSION_CODE__
    : undefined;
}
