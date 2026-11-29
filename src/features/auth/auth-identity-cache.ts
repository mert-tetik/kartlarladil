const LAST_AUTH_USER_ID_KEY = "foxiesdeck:last-auth-user-id:v1";
const MAX_USER_ID_LENGTH = 200;

function isValidUserId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_USER_ID_LENGTH;
}

/**
 * This is only a last-known identity hint for non-authoritative UI caches.
 * It must never be used to authorize a request or expose private account data
 * before Supabase confirms the current session.
 */
export function readLastKnownAuthUserId(): string | null {
  if (typeof window === "undefined") return null;

  try {
    const value = window.localStorage.getItem(LAST_AUTH_USER_ID_KEY);
    return isValidUserId(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeLastKnownAuthUserId(userId: string): void {
  if (typeof window === "undefined" || !isValidUserId(userId)) return;

  try {
    window.localStorage.setItem(LAST_AUTH_USER_ID_KEY, userId);
  } catch {
    // Local storage is an optimization only; Supabase remains authoritative.
  }
}

export function clearLastKnownAuthUserId(): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(LAST_AUTH_USER_ID_KEY);
  } catch {
    // Ignore storage errors.
  }
}
