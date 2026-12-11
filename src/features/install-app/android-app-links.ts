const DEFAULT_ANDROID_PACKAGE_NAME = "com.LigidTools.Glidecore";

export function resolveAndroidPackageName(configuredPackageName?: string | null) {
  const candidate = configuredPackageName?.trim();
  if (!candidate || !/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/u.test(candidate)) {
    return DEFAULT_ANDROID_PACKAGE_NAME;
  }

  return candidate;
}

const configuredPackageName = typeof process !== "undefined"
  ? process.env?.NEXT_PUBLIC_TWA_PACKAGE_NAME
  : undefined;

export const TWA_PACKAGE_NAME = resolveAndroidPackageName(configuredPackageName);
export const TWA_PLAY_STORE_URL =
  `https://play.google.com/store/apps/details?id=${encodeURIComponent(TWA_PACKAGE_NAME)}`;
