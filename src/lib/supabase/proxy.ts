import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseBrowserConfig, hasSupabaseBrowserConfig } from "@/lib/supabase/config";
import { SUPABASE_COOKIE_OPTIONS } from "@/lib/supabase/cookie-options";
import {
  applyNativeLaunchCacheHeaders,
  getSupabaseForwardedRequestHeaders,
  isDedicatedNativeLaunchPath,
} from "@/lib/supabase/native-launch-request";

export async function updateSupabaseSession(request: NextRequest) {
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

  // The native launch document is a user-independent shell. Do not refresh
  // Supabase auth here: a Set-Cookie response would make a cached shell
  // request user-specific and could leak session state through the CDN.
  if (isNativeLaunch) {
    return response;
  }

  if (!hasSupabaseBrowserConfig()) {
    return response;
  }

  const config = getSupabaseBrowserConfig();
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

  await supabase.auth.getClaims();

  return response;
}
