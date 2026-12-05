import type { AuthActionState } from "@/features/auth/auth-types";
import { requestNativeApi } from "./http";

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
      window.setTimeout(() => {
        window.location.assign(data.nextPath === "/native-launch" ? "/_vite-poc/" : data.nextPath!);
      }, 0);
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
  preferredLanguageCode?: string;
  preferredUiLocale?: string;
}) {
  const changes = [
    ...(input.preferredLanguageCode ? [["preferred_language_code", input.preferredLanguageCode] as const] : []),
    ...(input.preferredUiLocale ? [["preferred_ui_locale", input.preferredUiLocale] as const] : []),
  ];
  try {
    const results = await Promise.all(changes.map(([fieldName, value]) => requestNativeApi("/api/native-entry/profile", {
      method: "POST",
      body: JSON.stringify({ field: fieldName, value }),
    })));
    return results.every(({ response }) => response.ok)
      ? { status: "success", message: "" }
      : failure("Unable to save language preferences.");
  } catch {
    return failure("Unable to reach the FoxiesDeck service.");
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

export async function signInWithGoogleAction() {
  return failure("Google sign-in is unavailable in this local Vite PoC build.");
}

export async function logoutAction() {
  return failure("Sign-out is unavailable in this local Vite PoC build.");
}

export async function updateProfilePictureAction() {
  return failure("Profile picture updates are unavailable in this local Vite PoC build.");
}

export async function updateProfileAction() {
  return failure("Profile updates are unavailable in this local Vite PoC build.");
}

export async function resetPasswordAction() {
  return failure("Password recovery is unavailable in this local Vite PoC build.");
}

export async function updatePasswordAction() {
  return failure("Password updates are unavailable in this local Vite PoC build.");
}
