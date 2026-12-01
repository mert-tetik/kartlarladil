import type { NextRequest } from "next/server";

export const NATIVE_LAUNCH_REQUEST_HEADER = "x-foxiesdeck-native-launch";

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
