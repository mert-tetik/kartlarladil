(() => {
  "use strict";

  if (window.__FOXIESDECK_QA_ISOLATED__ === true) return;

  const projectId = "foxiesdeck";
  const supabaseHost = `${projectId}.invalid`;
  const userId = "00000000-0000-4000-8000-000000000033";
  const email = "migration-qa-returning-user@example.invalid";
  const nowSeconds = Math.floor(Date.now() / 1000);
  const profile = {
    displayName: "Migration QA User",
    preferredLanguageCode: "de",
    preferredUiLocale: "en",
    preferredTier: "A1",
    onboardingCompleted: true,
    aiPracticePoints: 0,
    chestPoints: 0,
    streakPoints: 0,
    missionPoints: 0,
    quizResultPoints: 0,
    quizResultMedals: 0,
    gamePoints: 0,
    gemPoints: 0,
    blueGems: 100,
    greenGems: 0,
    purpleGems: 0,
    pushMarketingEnabled: false,
    leaderboardVisible: false,
    theme: "default",
    profilePictureIndex: 0,
  };
  const profileRow = {
    display_name: profile.displayName,
    preferred_language_code: profile.preferredLanguageCode,
    preferred_ui_locale: profile.preferredUiLocale,
    preferred_tier: profile.preferredTier,
    onboarding_completed: true,
    ai_practice_points: profile.aiPracticePoints,
    chest_points: profile.chestPoints,
    streak_points: profile.streakPoints,
    mission_points: profile.missionPoints,
    quiz_result_points: profile.quizResultPoints,
    quiz_result_medals: profile.quizResultMedals,
    game_points: profile.gamePoints,
    gem_points: profile.gemPoints,
    blue_gems: profile.blueGems,
    green_gems: profile.greenGems,
    purple_gems: profile.purpleGems,
    push_marketing_enabled: false,
    leaderboard_visible: false,
    theme: profile.theme,
    profile_picture_index: 0,
  };
  const authUser = {
    id: userId,
    aud: "authenticated",
    role: "authenticated",
    email,
    email_confirmed_at: new Date().toISOString(),
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: {},
    identities: [{ provider: "email", identity_id: userId }],
    created_at: new Date(Date.now() - 86_400_000).toISOString(),
    updated_at: new Date().toISOString(),
  };
  const base64url = (value) => btoa(unescape(encodeURIComponent(JSON.stringify(value))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  const accessToken = `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url({
    iss: `https://${supabaseHost}/auth/v1`,
    sub: userId,
    aud: "authenticated",
    role: "authenticated",
    email,
    iat: nowSeconds,
    exp: nowSeconds + 86_400,
  })}.synthetic-qa-signature`;
  const session = {
    access_token: accessToken,
    token_type: "bearer",
    expires_in: 86_400,
    expires_at: nowSeconds + 86_400,
    refresh_token: "synthetic-qa-refresh-token",
    user: authUser,
  };
  const cookie = `sb-${projectId}-auth-token=base64-${base64url(session)}; path=/; SameSite=Lax`;
  try {
    document.cookie = cookie;
    localStorage.setItem(
      `foxiesdeck:auth-profile:v1:${encodeURIComponent(userId)}`,
      JSON.stringify({ version: 1, userId, savedAt: Date.now(), profile }),
    );
    localStorage.setItem("foxiesdeck:locale", "en");
    localStorage.setItem("foxiesdeck:landing-card-language", "de");
  } catch (error) {
    console.error("FoxiesDeck isolated QA session could not be seeded.", error);
  }

  const requestLog = [];
  const profilePreferenceRequestLog = [];
  window.__FOXIESDECK_QA_ISOLATED__ = true;
  window.__FOXIESDECK_QA_NETWORK_LOG__ = requestLog;
  window.__FOXIESDECK_QA_PROFILE_PREFERENCE_REQUESTS__ = profilePreferenceRequestLog;

  const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
  const emptyResponse = () => new Response(null, { status: 204, headers: { "cache-control": "no-store" } });

  function mockApi(url, method, requestBody) {
    if (method === "OPTIONS") return emptyResponse();
    if (url.pathname.includes("/analytics/") || url.pathname.endsWith("/analytics/events")) return emptyResponse();
    if (url.pathname.endsWith("/bootstrap")) {
      return jsonResponse({ schemaVersion: 2, authenticated: true, currentStreak: 0, streakDates: [] });
    }
    if (url.pathname.endsWith("/inventory")) {
      return jsonResponse({ status: "success", message: "", data: { cards: [], attempts: [] } });
    }
    if (
      url.pathname === "/api/leaderboard"
      || url.pathname === "/api/mobile/v1/leaderboard"
      || url.pathname === "/api/mobile/v1/native/leaderboard"
    ) {
      const requestedMode = url.searchParams.get("mode");
      const mode = requestedMode === "streaks" || requestedMode === "medals" ? requestedMode : "points";
      return jsonResponse({
        mode,
        viewer: {
          userId,
          position: 1,
          pointsPosition: 1,
          streakPosition: 1,
          medalsPosition: 1,
          displayName: profile.displayName,
          totalPoints: 0,
          streak: 0,
          medals: 0,
          leaderboardVisible: false,
        },
        entries: [],
        canViewLeaderboard: false,
      });
    }
    if (url.pathname === "/api/mobile/v1/profile" && method === "POST") {
      const validField = ["preferred_language_code", "preferred_ui_locale", "theme"].includes(requestBody?.field);
      const validValue = typeof requestBody?.value === "string" && requestBody.value.length > 0;
      if (!validField || !validValue) {
        return jsonResponse({ status: "error", errorCode: "invalid_request" }, 400);
      }
      if (requestBody.field === "preferred_language_code") {
        profile.preferredLanguageCode = requestBody.value;
        profileRow.preferred_language_code = requestBody.value;
      } else if (requestBody.field === "preferred_ui_locale") {
        profile.preferredUiLocale = requestBody.value;
        profileRow.preferred_ui_locale = requestBody.value;
      } else if (requestBody.field === "theme") {
        profile.theme = requestBody.value;
        profileRow.theme = requestBody.value;
      }
      return jsonResponse({ status: "success" });
    }
    if (/\/(?:missions|leaderboard|daily-streak|subscriptions|purchase|restore)(?:\/|$)/u.test(url.pathname)) {
      return jsonResponse({ status: "success", message: "", data: [] });
    }
    if (url.pathname.endsWith("/offline/reachability")) return jsonResponse({ available: true });
    if (method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE") {
      return jsonResponse({ status: "success", message: "Synthetic QA response", data: null });
    }
    return jsonResponse({ status: "success", message: "Synthetic QA response", data: null });
  }

  function mockSupabase(url, method) {
    if (method === "OPTIONS") return emptyResponse();
    if (url.pathname === "/auth/v1/user") return jsonResponse(authUser);
    if (url.pathname === "/auth/v1/token" && method === "POST") return jsonResponse(session);
    if (url.pathname === "/auth/v1/logout" && method === "POST") return emptyResponse();
    if (url.pathname === "/rest/v1/user_profiles" && method === "GET") return jsonResponse(profileRow);
    if (url.pathname.startsWith("/rest/v1/")) {
      return method === "GET" ? jsonResponse([]) : emptyResponse();
    }
    if (url.pathname.startsWith("/storage/v1/")) return jsonResponse({ error: "qa_storage_fixture_unavailable" }, 404);
    return jsonResponse({ error: "qa_mock_endpoint_unavailable" }, 404);
  }

  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    let requestBody = null;
    if (method === "POST" && url.pathname === "/api/mobile/v1/profile") {
      try {
        if (typeof init?.body === "string") requestBody = JSON.parse(init.body);
        else if (input instanceof Request) requestBody = await input.clone().json();
      } catch {}
    }
    let response;
    let service;

    if (url.origin === location.origin && url.pathname.startsWith("/api/")) {
      service = "mock-mobile-api";
      response = mockApi(url, method, requestBody);
    } else if (url.hostname === supabaseHost) {
      service = "mock-supabase";
      response = mockSupabase(url, method);
    } else {
      service = "blocked-fetch";
      response = jsonResponse({ error: "qa_network_blocked" }, 451);
    }

    requestLog.push({
      service,
      method,
      path: url.pathname,
      status: response.status,
      ...(url.pathname === "/api/mobile/v1/profile" && method === "POST"
        ? { field: requestBody?.field ?? null, value: requestBody?.value ?? null }
        : {}),
    });
    if (url.pathname === "/api/mobile/v1/profile" && method === "POST") {
      profilePreferenceRequestLog.push({ field: requestBody?.field ?? null, value: requestBody?.value ?? null, status: response.status });
    }
    return response;
  };

  try {
    if (typeof navigator.sendBeacon === "function") {
      Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: () => false });
    }
  } catch {}

  try {
    Object.defineProperty(window, "WebSocket", {
      configurable: true,
      value: class QaWebSocketBlocked {
        constructor() { throw new Error("WebSocket is disabled in the isolated FoxiesDeck QA build."); }
      },
    });
  } catch {}
})();
