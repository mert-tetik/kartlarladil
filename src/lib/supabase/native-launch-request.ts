import type { NextRequest } from "next/server";

export const NATIVE_LAUNCH_REQUEST_HEADER = "x-foxiesdeck-native-launch";
export const NATIVE_LAUNCH_CACHE_CONTROL = "public, max-age=0, must-revalidate";
export const NATIVE_LAUNCH_CDN_CACHE_CONTROL =
  "public, s-maxage=60, stale-while-revalidate=300";
export const NATIVE_LAUNCH_VERCEL_CDN_CACHE_CONTROL =
  "public, s-maxage=60, stale-while-revalidate=300";

export function applyNativeLaunchCacheHeaders(headers: Headers): void {
  headers.set("Cache-Control", NATIVE_LAUNCH_CACHE_CONTROL);
  headers.set("CDN-Cache-Control", NATIVE_LAUNCH_CDN_CACHE_CONTROL);
  headers.set("Vercel-CDN-Cache-Control", NATIVE_LAUNCH_VERCEL_CDN_CACHE_CONTROL);
}

export function isDedicatedNativeLaunchPath(pathname: string): boolean {
  return pathname === "/native-launch";
}

/** Only mark the exact native launch paths; never trust a client-supplied header. */
export function getSupabaseForwardedRequestHeaders(request: NextRequest): Headers {
  const forwardedHeaders = new Headers(request.headers);
  forwardedHeaders.delete(NATIVE_LAUNCH_REQUEST_HEADER);

  const { pathname, searchParams } = request.nextUrl;
  if (
    isDedicatedNativeLaunchPath(pathname) ||
    (pathname === "/" &&
      searchParams.get("twa") === "1" &&
      searchParams.get("native") === "1")
  ) {
    forwardedHeaders.set(NATIVE_LAUNCH_REQUEST_HEADER, "1");
  }

  return forwardedHeaders;
}
