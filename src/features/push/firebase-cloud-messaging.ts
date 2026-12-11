import "server-only";

import { createSign } from "node:crypto";

const FIREBASE_MESSAGING_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const ACCESS_TOKEN_SAFETY_WINDOW_MS = 60_000;
const MAX_SERVICE_ACCOUNT_JSON_CHARS = 32_000;

interface FirebaseServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

interface FirebaseAccessToken {
  value: string;
  expiresAt: number;
}

export interface FirebasePushData {
  title: string;
  body: string;
  targetUrl: string;
  tag: string;
  logId: string;
  openToken: string;
}

export class FirebaseMessagingDeliveryError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
    this.name = "FirebaseMessagingDeliveryError";
  }
}

let cachedAccessToken: FirebaseAccessToken | null = null;
let pendingAccessToken: Promise<FirebaseAccessToken> | null = null;

function readServiceAccount(environment: NodeJS.ProcessEnv = process.env): FirebaseServiceAccount {
  const raw = environment.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw || raw.length > MAX_SERVICE_ACCOUNT_JSON_CHARS) {
    throw new Error("Firebase Cloud Messaging is not configured.");
  }

  let account: Partial<FirebaseServiceAccount>;
  try {
    account = JSON.parse(raw) as Partial<FirebaseServiceAccount>;
  } catch {
    throw new Error("Firebase Cloud Messaging credentials are invalid.");
  }

  const projectId = account.project_id?.trim();
  const clientEmail = account.client_email?.trim();
  const privateKey = account.private_key?.replace(/\\n/gu, "\n").trim();
  if (
    !projectId || !/^[a-z0-9][a-z0-9-]{4,62}[a-z0-9]$/u.test(projectId)
    || !clientEmail || !/^[^\s@]+@[^\s@]+\.iam\.gserviceaccount\.com$/u.test(clientEmail)
    || !privateKey?.includes("-----BEGIN PRIVATE KEY-----")
    || !privateKey.includes("-----END PRIVATE KEY-----")
  ) {
    throw new Error("Firebase Cloud Messaging credentials are invalid.");
  }

  return { project_id: projectId, client_email: clientEmail, private_key: privateKey };
}

export function isFirebaseMessagingConfigured(environment: NodeJS.ProcessEnv = process.env): boolean {
  try {
    readServiceAccount(environment);
    return true;
  } catch {
    return false;
  }
}

function encodeBase64Url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

function createServiceAccountAssertion(account: FirebaseServiceAccount, nowSeconds = Math.floor(Date.now() / 1000)) {
  const header = encodeBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = encodeBase64Url(JSON.stringify({
    iss: account.client_email,
    scope: FIREBASE_MESSAGING_SCOPE,
    aud: OAUTH_TOKEN_URL,
    iat: nowSeconds,
    exp: nowSeconds + 3_600,
  }));
  const unsigned = `${header}.${claims}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  return `${unsigned}.${signer.sign(account.private_key).toString("base64url")}`;
}

async function getAccessToken(fetcher: typeof fetch): Promise<FirebaseAccessToken> {
  if (cachedAccessToken && cachedAccessToken.expiresAt - ACCESS_TOKEN_SAFETY_WINDOW_MS > Date.now()) {
    return cachedAccessToken;
  }
  if (pendingAccessToken) return pendingAccessToken;

  pendingAccessToken = (async () => {
    const account = readServiceAccount();
    const assertion = createServiceAccountAssertion(account);
    const response = await fetcher(OAUTH_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const payload = await response.json().catch(() => ({})) as {
      access_token?: unknown;
      expires_in?: unknown;
    };
    if (!response.ok || typeof payload.access_token !== "string" || !payload.access_token) {
      throw new Error(`Firebase OAuth token request failed (${response.status}).`);
    }

    const expiresInSeconds = typeof payload.expires_in === "number" && Number.isFinite(payload.expires_in)
      ? Math.max(60, Math.min(payload.expires_in, 3_600))
      : 3_600;
    const token = {
      value: payload.access_token,
      expiresAt: Date.now() + expiresInSeconds * 1_000,
    };
    cachedAccessToken = token;
    return token;
  })();

  try {
    return await pendingAccessToken;
  } finally {
    pendingAccessToken = null;
  }
}

export async function sendFirebaseDataMessage(
  registrationToken: string,
  data: FirebasePushData,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const token = registrationToken.trim();
  if (!/^[A-Za-z0-9:_-]{20,4096}$/u.test(token)) {
    throw new FirebaseMessagingDeliveryError("fcm_registration_invalid", 410);
  }

  const account = readServiceAccount();
  const accessToken = await getAccessToken(fetcher);
  const response = await fetcher(
    `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken.value}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        message: {
          token,
          data: {
            title: data.title,
            body: data.body,
            targetUrl: data.targetUrl,
            tag: data.tag,
            logId: data.logId,
            openToken: data.openToken,
          },
          android: { priority: "HIGH" },
        },
      }),
    },
  );

  if (response.ok) return;

  const payload = await response.json().catch(() => ({})) as {
    error?: { status?: unknown };
  };
  const errorStatus = typeof payload.error?.status === "string" ? payload.error.status : "UNKNOWN";
  const registrationExpired = response.status === 404 || errorStatus === "UNREGISTERED";
  throw new FirebaseMessagingDeliveryError(
    registrationExpired ? "fcm_registration_unregistered" : `fcm_send_failed_${response.status}_${errorStatus}`,
    registrationExpired ? 410 : response.status,
  );
}

export function resetFirebaseMessagingTokenCacheForTests() {
  cachedAccessToken = null;
  pendingAccessToken = null;
}
