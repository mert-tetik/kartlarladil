import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { z } from "zod";

import {
  loginSchema,
  registerSchema,
} from "@/features/auth/auth-schemas";
import { DEFAULT_AUTH_REDIRECT, getSafeNextPath } from "@/features/auth/auth-redirects";
import { ensureUserProfile, getRequestOrigin } from "@/features/auth/auth-session";
import { recordAppLogin } from "@/features/auth/login-events";
import { getMobileTutorialPreferences } from "@/features/auth/mobile-auth-paths";
import { createTranslator } from "@/i18n/dictionaries";
import { getServerLocale } from "@/i18n/server";
import { getSupabaseBrowserConfig, hasSupabaseBrowserConfig } from "@/lib/supabase/config";
import { SUPABASE_COOKIE_OPTIONS } from "@/lib/supabase/cookie-options";
import { isLanguageCode, isLocaleCode } from "@/data/languages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const nativeAuthRequestSchema = z.object({
  mode: z.enum(["login", "register"]),
  email: z.string().max(320),
  password: z.string().max(200),
  displayName: z.string().max(80).optional().default(""),
  consent: z.string().optional().default(""),
  next: z.string().max(2_000).optional(),
  onboardingUi: z.string().max(16).optional(),
  learningLanguage: z.string().max(16).optional(),
  profilePictureIndex: z.number().int().min(0).max(18).optional(),
}).strict();

function responseJson(body: Record<string, unknown>, status = 200) {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function responseError(message: string, status = 400) {
  return responseJson({ message }, status);
}

export async function POST(request: NextRequest) {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 16_384) {
    return responseError("Authentication request is too large.", 413);
  }

  const locale = await getServerLocale();
  const t = createTranslator(locale);

  if (!hasSupabaseBrowserConfig()) {
    return responseError(t("auth.message.notConfigured"), 503);
  }

  const rawBody = await request.text().catch(() => "");
  if (rawBody.length > 16_384) {
    return responseError("Authentication request is too large.", 413);
  }
  const body = (() => {
    try {
      return JSON.parse(rawBody) as unknown;
    } catch {
      return null;
    }
  })();
  const input = nativeAuthRequestSchema.safeParse(body);
  if (!input.success) {
    return responseError(t("auth.validation.checkFields"), 400);
  }

  const nextPath = getSafeNextPath(input.data.next, DEFAULT_AUTH_REDIRECT);
  const nativeOnboarding = input.data.onboardingUi && input.data.learningLanguage && input.data.profilePictureIndex !== undefined
    ? isLocaleCode(input.data.onboardingUi) &&
      isLanguageCode(input.data.learningLanguage)
    : false;
  if (input.data.mode === "register" && (input.data.onboardingUi || input.data.learningLanguage || input.data.profilePictureIndex !== undefined) && !nativeOnboarding) {
    return responseError(t("auth.validation.checkFields"), 400);
  }
  const parsed = input.data.mode === "register"
    ? registerSchema.safeParse({
      email: input.data.email,
      password: input.data.password,
      displayName: input.data.displayName,
      next: nextPath,
      consent: input.data.consent,
    })
    : loginSchema.safeParse({
      email: input.data.email,
      password: input.data.password,
      next: nextPath,
    });

  if (!parsed.success) {
    return responseError(t("auth.validation.checkFields"), 400);
  }

  const config = getSupabaseBrowserConfig();
  const cookiesToSetOnResponse: Array<{
    name: string;
    value: string;
    options?: Record<string, unknown>;
  }> = [];
  const supabase = createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          cookiesToSetOnResponse.push({ name, value, options });
        });
      },
    },
    cookieOptions: SUPABASE_COOKIE_OPTIONS,
  });

  if (input.data.mode === "login") {
    const { error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error) {
      return responseError(t("auth.message.invalidCredentials"), 401);
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    let destination = nextPath;
    if (user) {
      const [, profileResult] = await Promise.all([
        recordAppLogin(user.id),
        ensureUserProfile(supabase, user, { source: "password_login" }),
      ]);
      if (!profileResult.onboardingCompleted && !getMobileTutorialPreferences(nextPath)) {
        destination = `/register/preferences?next=${encodeURIComponent(nextPath)}`;
      }
    }

    const response = responseJson({ nextPath: destination });
    cookiesToSetOnResponse.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options);
    });
    return response;
  }

  const registerData = parsed.data as z.infer<typeof registerSchema>;
  const origin = await getRequestOrigin();
  const { data, error } = await supabase.auth.signUp({
    email: registerData.email,
    password: registerData.password,
    options: {
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
      data: { display_name: registerData.displayName },
    },
  });

  if (error) {
    return responseError(t("auth.message.registerFailed"), 400);
  }

  if (data.session && data.user) {
    await Promise.all([
      recordAppLogin(data.user.id),
      ensureUserProfile(supabase, data.user, {
        displayName: registerData.displayName,
        source: "password_signup",
      }),
    ]);

    if (nativeOnboarding) {
      const { error: onboardingError } = await supabase.from("user_profiles").update({
        preferred_ui_locale: input.data.onboardingUi,
        preferred_language_code: input.data.learningLanguage,
        profile_picture_index: input.data.profilePictureIndex,
        onboarding_completed: true,
        updated_at: new Date().toISOString(),
      }).eq("user_id", data.user.id);
      if (onboardingError) return responseError(t("auth.message.onboardingSaveFailed"), 500);
    }

    // Keep the original mobile tutorial handoff intact. The native shell will
    // reveal this route once its WebView session reports the new account.
    const response = responseJson({
      nextPath: nativeOnboarding
        ? "/native-launch"
        : getMobileTutorialPreferences(nextPath)
          ? nextPath
          : "/register/preferences?next=" + encodeURIComponent(nextPath),
    });
    cookiesToSetOnResponse.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options);
    });
    return response;
  }

  return responseJson({
    needsConfirmation: true,
    message: t("auth.message.registerConfirmation"),
  });
}
