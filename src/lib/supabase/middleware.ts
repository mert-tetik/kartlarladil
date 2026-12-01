import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { getSupabaseBrowserConfig } from "@/lib/supabase/config";
import { SUPABASE_COOKIE_OPTIONS } from "@/lib/supabase/cookie-options";
import {
  applyNativeLaunchCacheHeaders,
  getSupabaseForwardedRequestHeaders,
  isDedicatedNativeLaunchPath,
} from "@/lib/supabase/native-launch-request";

export async function updateSession(request: NextRequest) {
  const config = getSupabaseBrowserConfig();
  const isNativeLaunch = isDedicatedNativeLaunchPath(request.nextUrl.pathname);
  const createForwardedResponse = () => {
    const response = NextResponse.next({
      request: { headers: getSupabaseForwardedRequestHeaders(request) },
    });

    if (isNativeLaunch) {
      applyNativeLaunchCacheHeaders(response.headers);
    }

    return response;
  };
  let response = createForwardedResponse();

  if (isNativeLaunch) {
    return response;
  }

  const supabase = createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        response = createForwardedResponse();

        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
    cookieOptions: SUPABASE_COOKIE_OPTIONS,
  });

  // Verify and refresh the session using the locally verifiable claims path
  // where supported, avoiding an unnecessary network round trip per request.
  await supabase.auth.getClaims();

  return response;
}
