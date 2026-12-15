import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hasPersistedSupabaseAuth } from "./auth-session-storage";

describe("hasPersistedSupabaseAuth", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    document.cookie = "sb-test-auth-token=; Max-Age=0; path=/";
  });

  afterEach(() => {
    window.history.replaceState({}, "", "/");
    document.cookie = "sb-test-auth-token=; Max-Age=0; path=/";
  });

  it("reports no stored session when auth storage is empty", () => {
    expect(hasPersistedSupabaseAuth()).toBe(false);
  });

  it("recognizes Supabase auth tokens without reading or trusting their contents", () => {
    window.localStorage.setItem("sb-project-auth-token.0", "opaque-test-value");

    expect(hasPersistedSupabaseAuth()).toBe(true);
  });

  it("recognizes the server-issued Supabase auth cookie by name only", () => {
    document.cookie = "sb-project-auth-token.0=opaque-test-value; path=/";

    expect(hasPersistedSupabaseAuth()).toBe(true);
  });

  it("treats OAuth callback state as auth still being resolved", () => {
    window.history.replaceState({}, "", "/auth/callback?code=opaque-test-code");

    expect(hasPersistedSupabaseAuth()).toBe(true);
  });
});
