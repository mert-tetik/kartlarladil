/**
 * Vite's browser build must never include the Next server Supabase clients.
 * Any client dependency that crosses this boundary is a PoC wiring bug.
 */
export function createSupabaseAdminClient(): never {
  throw new Error("The Supabase admin client is server-only and cannot be used by the Vite PoC.");
}

export async function createSupabaseServerClient(): Promise<never> {
  throw new Error("The Supabase server client is server-only and cannot be used by the Vite PoC.");
}
