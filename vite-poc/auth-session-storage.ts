const SUPABASE_AUTH_STORAGE_KEY = /^sb-.+-auth-token(?:\.\d+)?$/;

/**
 * Only detects whether a Supabase auth flow may be in progress. This is never
 * used to authenticate a user or authorize access to private data.
 */
export function hasPersistedSupabaseAuth(): boolean {
  if (typeof window === "undefined") return true;

  try {
    const url = new URL(window.location.href);
    if (
      url.pathname.startsWith("/auth/callback") ||
      url.pathname.startsWith("/auth/recovery") ||
      ["code", "access_token", "refresh_token", "error"].some((key) => url.searchParams.has(key))
    ) {
      return true;
    }

    const cookieNames = document.cookie
      .split(";")
      .map((part) => part.trim().split("=", 1)[0] ?? "");
    if (cookieNames.some((name) => SUPABASE_AUTH_STORAGE_KEY.test(name))) return true;

    for (const storage of [window.localStorage, window.sessionStorage]) {
      for (let index = 0; index < storage.length; index += 1) {
        if (SUPABASE_AUTH_STORAGE_KEY.test(storage.key(index) ?? "")) return true;
      }
    }

    return false;
  } catch {
    // If storage cannot be inspected, conservatively wait for Supabase Auth.
    return true;
  }
}
