import { MOBILE_API_VERSION } from "@/lib/mobile-client-version";

export { MOBILE_API_VERSION };
export const MIN_ANDROID_VERSION_CODE_ENV = "FOXIESDECK_MIN_ANDROID_VERSION_CODE";
export const MIN_ANDROID_VERSION_CODE_HEADER = "X-FoxiesDeck-Min-Android-Version-Code";
export const ANDROID_VERSION_CODE_HEADER = "X-FoxiesDeck-App-Version-Code";
export const ANDROID_VITE_CLIENT_HEADER = "X-FoxiesDeck-Client";

type Environment = Readonly<Record<string, string | undefined>>;

export type MobileClientCompatibility =
  | { status: "compatible"; minimumVersionCode: number }
  | { status: "invalid_client_version"; minimumVersionCode: number }
  | { status: "update_required"; minimumVersionCode: number; currentVersionCode: number }
  | { status: "invalid_server_policy" };

export function getMinimumAndroidVersionCode(environment: Environment = process.env) {
  const raw = environment[MIN_ANDROID_VERSION_CODE_ENV]?.trim();
  if (!raw) return 0;
  if (!/^\d{1,9}$/u.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/** Missing version headers remain compatible with already-shipped clients. */
export function checkMobileClientCompatibility(
  request: Request,
  environment: Environment = process.env,
): MobileClientCompatibility {
  const minimumVersionCode = getMinimumAndroidVersionCode(environment);
  if (minimumVersionCode === null) return { status: "invalid_server_policy" };

  if (request.headers.get(ANDROID_VITE_CLIENT_HEADER) !== "android-vite") {
    return { status: "compatible", minimumVersionCode };
  }

  const rawVersionCode = request.headers.get(ANDROID_VERSION_CODE_HEADER);
  if (!rawVersionCode) return { status: "compatible", minimumVersionCode };
  if (!/^\d{1,9}$/u.test(rawVersionCode)) {
    return { status: "invalid_client_version", minimumVersionCode };
  }

  const currentVersionCode = Number(rawVersionCode);
  if (!Number.isSafeInteger(currentVersionCode)) {
    return { status: "invalid_client_version", minimumVersionCode };
  }

  return currentVersionCode < minimumVersionCode
    ? { status: "update_required", minimumVersionCode, currentVersionCode }
    : { status: "compatible", minimumVersionCode };
}
