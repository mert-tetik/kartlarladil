import { NextResponse, type NextRequest } from "next/server";
import {
  MIN_ANDROID_VERSION_CODE_HEADER,
  MOBILE_API_VERSION,
  checkMobileClientCompatibility,
} from "@/lib/mobile-api-compatibility";
import { TWA_PLAY_STORE_URL } from "@/features/install-app/android-app-links";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

type MobileMethod = "GET" | "POST" | "PATCH" | "DELETE";
type MobileHandler = (request: NextRequest) => Promise<Response>;

const handlers: Record<string, Partial<Record<MobileMethod, MobileHandler>>> = {
  auth: {
    POST: async (request) => (await import("@/app/api/native-auth/route")).POST(request),
  },
  "auth-actions": {
    POST: async (request) => (await import("@/app/api/native-entry/auth-actions/route")).POST(request),
  },
  bootstrap: {
    GET: async () => (await import("@/app/api/native-entry/bootstrap/route")).GET(),
  },
  mutate: {
    POST: async (request) => (await import("@/app/api/native-entry/mutate/route")).POST(request),
  },
  rewards: {
    POST: async (request) => (await import("@/app/api/native-entry/rewards/route")).POST(request),
  },
  review: {
    GET: async () => (await import("@/app/api/native-entry/review/route")).GET(),
  },
  inventory: {
    GET: async () => (await import("@/app/api/native-entry/inventory/route")).GET(),
    POST: async (request) => (await import("@/app/api/native-entry/inventory/route")).POST(request),
  },
  progress: {
    GET: async () => (await import("@/app/api/native-entry/progress/route")).GET(),
  },
  "custom-cards": {
    GET: async () => (await import("@/app/api/native-entry/custom-cards/route")).GET(),
  },
  "custom-card-limit": {
    POST: async (request) => (await import("@/app/api/native-entry/custom-card-limit/route")).POST(request),
  },
  "custom-card": {
    POST: async (request) => (await import("@/app/api/cards/offline-create/route")).POST(request),
  },
  "auth/profile-bootstrap": {
    POST: async () => (await import("@/app/api/auth/profile-bootstrap/route")).POST(),
  },
  "analytics/events": {
    POST: async (request) => (await import("@/app/api/analytics/events/route")).POST(request),
  },
  "analytics/performance": {
    GET: async () => (await import("@/app/api/analytics/performance/route")).GET(),
    PATCH: async (request) => (await import("@/app/api/analytics/performance/route")).PATCH(request),
    POST: async (request) => (await import("@/app/api/analytics/performance/route")).POST(request),
  },
  "analytics/sessions": {
    POST: async (request) => (await import("@/app/api/analytics/sessions/route")).POST(request),
  },
  "ai-practice/chat": {
    POST: async (request) => (await import("@/app/api/ai-practice/chat/route")).POST(request),
  },
  "ai-practice/score": {
    POST: async (request) => (await import("@/app/api/ai-practice/score/route")).POST(request),
  },
  "ai-practice/translate": {
    POST: async (request) => (await import("@/app/api/ai-practice/translate/route")).POST(request),
  },
  "ask/chat": {
    POST: async (request) => (await import("@/app/api/ask/chat/route")).POST(request),
  },
  "cards/generate": {
    POST: async (request) => (await import("@/app/api/cards/generate/route")).POST(request),
  },
  "cards/generate-batch": {
    POST: async (request) => (await import("@/app/api/cards/generate-batch/route")).POST(request),
  },
  "cards/grammar": {
    POST: async (request) => (await import("@/app/api/cards/grammar/route")).POST(request),
  },
  "cards/image-text-translate": {
    POST: async (request) => (await import("@/app/api/cards/image-text-translate/route")).POST(request),
  },
  "cards/normalize-image": {
    POST: async (request) => (await import("@/app/api/cards/normalize-image/route")).POST(request),
  },
  "cards/offline-create": {
    POST: async (request) => (await import("@/app/api/cards/offline-create/route")).POST(request),
  },
  "cards/pronunciation": {
    POST: async (request) => (await import("@/app/api/cards/pronunciation/route")).POST(request),
  },
  "cards/translate-word": {
    POST: async (request) => (await import("@/app/api/cards/translate-word/route")).POST(request),
  },
  "leaderboard/consent": {
    POST: async (request) => (await import("@/app/api/leaderboard/consent/route")).POST(request),
  },
  leaderboard: {
    GET: async (request) => (await import("@/app/api/leaderboard/route")).GET(request),
  },
  "native/leaderboard": {
    GET: async (request) => (await import("@/app/api/native-entry/leaderboard/route")).GET(request),
  },
  "offline/reachability": {
    GET: async () => (await import("@/app/api/offline/reachability/route")).GET(),
  },
  "pricing/exchange-rate": {
    GET: async (request) => (await import("@/app/api/pricing/exchange-rate/route")).GET(request),
  },
  "push/activity": {
    POST: async (request) => (await import("@/app/api/push/activity/route")).POST(request),
  },
  "push/fcm-subscriptions": {
    POST: async (request) => (await import("@/app/api/push/fcm-subscriptions/route")).POST(request),
    DELETE: async (request) => (await import("@/app/api/push/fcm-subscriptions/route")).DELETE(request),
  },
  "push/open": {
    POST: async (request) => (await import("@/app/api/push/open/route")).POST(request),
  },
  "push/subscriptions": {
    POST: async (request) => (await import("@/app/api/push/subscriptions/route")).POST(request),
    DELETE: async (request) => (await import("@/app/api/push/subscriptions/route")).DELETE(request),
  },
  "quiz/bonus": {
    POST: async (request) => (await import("@/app/api/quiz/bonus/route")).POST(request),
  },
  "quiz/validate-answer": {
    POST: async (request) => (await import("@/app/api/quiz/validate-answer/route")).POST(request),
  },
  profile: {
    POST: async (request) => (await import("@/app/api/native-entry/profile/route")).POST(request),
  },
  onboarding: {
    POST: async (request) => (await import("@/app/api/native-entry/onboarding/route")).POST(request),
  },
  missions: {
    GET: async () => (await import("@/app/api/native-entry/missions/route")).GET(),
    POST: async (request) => (await import("@/app/api/native-entry/missions/route")).POST(request),
  },
  "gem-convert": {
    POST: async (request) => (await import("@/app/api/native-entry/gem-convert/route")).POST(request),
  },
  groups: {
    GET: async (request) => (await import("@/app/api/native-entry/groups/route")).GET(request),
  },
  "image-translations": {
    POST: async (request) => (await import("@/app/api/native-entry/image-translations/route")).POST(request),
  },
  purchase: {
    POST: async (request) => (await import("@/app/api/native-entry/purchase/route")).POST(request),
  },
  subscription: {
    GET: async () => (await import("@/app/api/native-entry/subscription/route")).GET(),
    POST: async (request) => (await import("@/app/api/native-entry/subscription/route")).POST(request),
  },
};

async function dispatch(request: NextRequest, params: Promise<{ path: string[] }>, method: MobileMethod) {
  const compatibility = checkMobileClientCompatibility(request);
  if (compatibility.status === "invalid_server_policy") {
    return withMobileApiHeaders(NextResponse.json(
      { status: "error", errorCode: "mobile_api_policy_invalid" },
      { status: 503 },
    ), 0);
  }
  if (compatibility.status === "invalid_client_version") {
    return withMobileApiHeaders(NextResponse.json(
      { status: "error", errorCode: "invalid_client_version" },
      { status: 400 },
    ), compatibility.minimumVersionCode);
  }
  if (compatibility.status === "update_required") {
    return withMobileApiHeaders(NextResponse.json(
      {
        status: "error",
        errorCode: "client_update_required",
        minimumVersionCode: compatibility.minimumVersionCode,
        currentVersionCode: compatibility.currentVersionCode,
        updateUrl: TWA_PLAY_STORE_URL,
      },
      { status: 426 },
    ), compatibility.minimumVersionCode);
  }

  const path = (await params).path.join("/");
  const handler = handlers[path]?.[method];

  if (!handler) {
    const allowedMethods = Object.keys(handlers[path] ?? {}).join(", ");
    const response = NextResponse.json(
      { status: "error", errorCode: handlers[path] ? "method_not_allowed" : "endpoint_not_found" },
      { status: handlers[path] ? 405 : 404, headers: allowedMethods ? { Allow: allowedMethods } : undefined },
    );
    return withMobileApiHeaders(response, compatibility.minimumVersionCode);
  }

  const response = await handler(request);
  return withMobileApiHeaders(response, compatibility.minimumVersionCode);
}

function withMobileApiHeaders(response: Response, minimumVersionCode: number) {
  response.headers.set("X-FoxiesDeck-API-Version", MOBILE_API_VERSION);
  response.headers.set(MIN_ANDROID_VERSION_CODE_HEADER, String(minimumVersionCode));
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return dispatch(request, context.params, "GET");
}

export async function POST(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return dispatch(request, context.params, "POST");
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return dispatch(request, context.params, "DELETE");
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return dispatch(request, context.params, "PATCH");
}
