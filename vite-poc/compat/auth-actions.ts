import type { AuthActionState } from "@/features/auth/auth-types";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { hasSupabaseBrowserConfig } from "@/lib/supabase/config";
import { navigateWithinPoc, reloadWithinPoc, requestNativeApi } from "./http";

const MOBILE_LOGOUT_AUTH_KEY = "foxiesdeck:mobile-logout-auth";
const MOBILE_LOGOUT_AUTH_EVENT = "foxiesdeck:mobile-logout-auth-requested";

function field(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

function failure(message: string): AuthActionState {
  return { status: "error", message: message || "Authentication request failed." };
}

async function submitCredentials(mode: "login" | "register", formData: FormData): Promise<AuthActionState> {
  try {
    const { response, data } = await requestNativeApi<{
      message?: string;
      nextPath?: string;
      needsConfirmation?: boolean;
    }>("/api/native-auth", {
      method: "POST",
      body: JSON.stringify({
        mode,
        email: field(formData, "email"),
        password: field(formData, "password"),
        displayName: field(formData, "displayName"),
        consent: field(formData, "consent"),
        next: field(formData, "next") || "/",
      }),
    });

    if (!response.ok) return failure(data.message ?? "Please check your details and try again.");
    if (data.needsConfirmation) {
      return { status: "success", message: data.message ?? "" };
    }

    if (data.nextPath) {
      // Password auth is completed by the server and delivered as Supabase
      // cookies. A SPA-only navigation leaves the already-initialized browser
      // client signed out; reload the local Vite document so it restores those
      // cookies and emits the normal initial auth session.
      reloadWithinPoc(data.nextPath);
    }
    return { status: "success", message: "" };
  } catch {
    return failure("Unable to reach the FoxiesDeck service.");
  }
}

export async function loginAction(_state: AuthActionState, formData: FormData) {
  return submitCredentials("login", formData);
}

export async function registerAction(_state: AuthActionState, formData: FormData) {
  return submitCredentials("register", formData);
}

export async function completeOnboardingAction(_state: AuthActionState, formData: FormData) {
  try {
    const { response, data } = await requestNativeApi<{ message?: string }>("/api/native-entry/onboarding", {
      method: "POST",
      body: JSON.stringify({
        uiLocale: field(formData, "uiLocale") || field(formData, "preferredUiLocale"),
        learningLanguage: field(formData, "learningLanguage") || field(formData, "preferredLanguageCode"),
        preferredTier: field(formData, "preferredTier") || undefined,
        profilePictureIndex: Number(field(formData, "profilePictureIndex")),
      }),
    });
    return response.ok ? { status: "success", message: "" } : failure(data.message ?? "Unable to save onboarding preferences.");
  } catch {
    return failure("Unable to reach the FoxiesDeck service.");
  }
}

export async function updateMobileLoginLanguagePreferencesAction(_state: AuthActionState, formData: FormData) {
  return completeOnboardingAction(_state, formData);
}

export async function updateLanguagePreferenceAction(input: {
  field: "preferred_language_code" | "preferred_ui_locale";
  value: string;
}) {
  try {
    const { response } = await requestNativeApi("/api/native-entry/profile", {
      method: "POST",
      body: JSON.stringify(input),
    });
    if (!response.ok) throw new Error("Unable to save language preferences.");
  } catch {
    throw new Error("Unable to save language preferences.");
  }
}

export async function updateThemeAction(themeId: string) {
  try {
    const { response, data } = await requestNativeApi<{ message?: string }>("/api/native-entry/profile", {
      method: "POST",
      body: JSON.stringify({ field: "theme", value: themeId }),
    });
    return response.ok ? { status: "success", message: "" } : failure(data.message ?? "Unable to save theme.");
  } catch {
    return failure("Unable to reach the FoxiesDeck service.");
  }
}

async function postAuthAction<T>(body: Record<string, unknown>, fallback: T): Promise<T> {
  try {
    const { response, data } = await requestNativeApi<T>("/api/native-entry/auth-actions", {
      method: "POST",
      body: JSON.stringify(body),
    });
    return response.ok ? data : fallback;
  } catch {
    return fallback;
  }
}

export async function logoutAction(formData: FormData): Promise<AuthActionState> {
  const mobileLogout = field(formData, "mobileLogout") === "1" ? "1" : "0";
  const result = await postAuthAction<AuthActionState>(
    { operation: "logout", mobileLogout },
    failure("Unable to sign out."),
  );
  if (result.status !== "success") return result;

  try {
    if (hasSupabaseBrowserConfig()) await createSupabaseBrowserClient().auth.signOut({ scope: "local" });
  } catch {
    // The server action has already cleared the HttpOnly session cookies.
  }

  if (mobileLogout === "1") {
    window.sessionStorage.setItem(MOBILE_LOGOUT_AUTH_KEY, "1");
    window.dispatchEvent(new Event(MOBILE_LOGOUT_AUTH_EVENT));
  }

  navigateWithinPoc(mobileLogout === "1" ? "/login" : "/");
  return result;
}

export async function updateProfilePictureAction(profilePictureIndex: number): Promise<AuthActionState> {
  return postAuthAction(
    { operation: "update_profile_picture", profilePictureIndex },
    failure("Unable to save the profile picture."),
  );
}

export async function updateProfileAction(_state: AuthActionState, formData: FormData): Promise<AuthActionState> {
  return postAuthAction({
    operation: "update_profile",
    displayName: field(formData, "displayName"),
    preferredLanguageCode: field(formData, "preferredLanguageCode"),
    preferredUiLocale: field(formData, "preferredUiLocale"),
    preferredTier: field(formData, "preferredTier"),
    leaderboardVisible: field(formData, "leaderboardVisible") === "on",
  }, failure("Unable to save your profile."));
}

export async function resetPasswordAction(_state: AuthActionState, formData: FormData): Promise<AuthActionState> {
  return postAuthAction(
    { operation: "reset_password", email: field(formData, "email") },
    failure("Unable to send the password reset email."),
  );
}

export async function updatePasswordAction(_state: AuthActionState, formData: FormData): Promise<AuthActionState> {
  return postAuthAction({
    operation: "update_password",
    password: field(formData, "password"),
    confirmPassword: field(formData, "confirmPassword"),
  }, failure("Unable to update the password."));
}

export async function deleteAccountAction(_state: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const result = await postAuthAction<AuthActionState>(
    { operation: "delete_account", confirmation: field(formData, "confirmation") },
    failure("Unable to delete this account."),
  );
  if (result.status === "success") {
    try {
      if (hasSupabaseBrowserConfig()) await createSupabaseBrowserClient().auth.signOut({ scope: "local" });
    } catch {
      // Server-side account deletion already invalidated the account session.
    }
    navigateWithinPoc("/login");
  }
  return result;
}
