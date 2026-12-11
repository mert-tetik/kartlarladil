import { generateKeyPairSync } from "node:crypto";
import {
  FirebaseMessagingDeliveryError,
  isFirebaseMessagingConfigured,
  resetFirebaseMessagingTokenCacheForTests,
  sendFirebaseDataMessage,
} from "@/features/push/firebase-cloud-messaging";

describe("Firebase Cloud Messaging server adapter", () => {
  const previousCredential = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2_048 });
  const credentials = JSON.stringify({
    project_id: "foxiesdeck-test",
    client_email: "messaging-test@foxiesdeck-test.iam.gserviceaccount.com",
    private_key: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
  });
  const payload = {
    title: "Cards are waiting",
    body: "Continue learning.",
    targetUrl: "https://www.foxiesdeck.com/",
    tag: "inactivity-1",
    logId: "notification-log-id",
    openToken: "opaque-open-token",
  };

  beforeEach(() => {
    process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON = credentials;
    resetFirebaseMessagingTokenCacheForTests();
  });

  afterEach(() => {
    if (previousCredential === undefined) delete process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;
    else process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON = previousCredential;
    resetFirebaseMessagingTokenCacheForTests();
  });

  it("sends only string data fields through the authenticated FCM HTTP v1 API", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: "short-lived-access-token", expires_in: 3_600 }))
      .mockResolvedValueOnce(Response.json({ name: "projects/foxiesdeck-test/messages/1" }));

    await sendFirebaseDataMessage("fcm-token-12345678901234567890", payload, fetcher);

    expect(fetcher).toHaveBeenCalledTimes(2);
    const oauthRequest = fetcher.mock.calls[0];
    expect(String(oauthRequest[0])).toBe("https://oauth2.googleapis.com/token");
    const assertion = new URLSearchParams(String(oauthRequest[1]?.body)).get("assertion");
    expect(assertion?.split(".")).toHaveLength(3);
    const claims = JSON.parse(Buffer.from(assertion!.split(".")[1], "base64url").toString("utf8"));
    expect(claims).toMatchObject({
      iss: "messaging-test@foxiesdeck-test.iam.gserviceaccount.com",
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
    });

    const fcmRequest = fetcher.mock.calls[1];
    expect(String(fcmRequest[0])).toBe("https://fcm.googleapis.com/v1/projects/foxiesdeck-test/messages:send");
    expect(new Headers(fcmRequest[1]?.headers).get("Authorization")).toBe("Bearer short-lived-access-token");
    expect(JSON.parse(String(fcmRequest[1]?.body))).toEqual({
      message: {
        token: "fcm-token-12345678901234567890",
        data: payload,
        android: { priority: "HIGH" },
      },
    });
  });

  it("reuses a valid short-lived OAuth token across sends", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: "cached-token", expires_in: 3_600 }))
      .mockResolvedValue(Response.json({ name: "projects/foxiesdeck-test/messages/1" }));

    await sendFirebaseDataMessage("fcm-token-12345678901234567890", payload, fetcher);
    await sendFirebaseDataMessage("fcm-token-12345678901234567890", payload, fetcher);

    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("rejects malformed registration tokens without making network requests", async () => {
    const fetcher = vi.fn<typeof fetch>();

    await expect(sendFirebaseDataMessage("invalid", payload, fetcher)).rejects.toMatchObject({
      name: "FirebaseMessagingDeliveryError",
      statusCode: 410,
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("marks unregistered device tokens for deactivation without returning provider payloads", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: "short-lived-access-token", expires_in: 3_600 }))
      .mockResolvedValueOnce(Response.json({ error: { status: "UNREGISTERED", message: "private token detail" } }, { status: 404 }));

    const result = sendFirebaseDataMessage("fcm-token-12345678901234567890", payload, fetcher);
    await expect(result).rejects.toBeInstanceOf(FirebaseMessagingDeliveryError);
    await expect(result).rejects.toMatchObject({ message: "fcm_registration_unregistered", statusCode: 410 });
    expect(isFirebaseMessagingConfigured()).toBe(true);
  });

  it("fails closed when server credentials are malformed", async () => {
    process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON = "not-json";

    expect(isFirebaseMessagingConfigured()).toBe(false);
    await expect(sendFirebaseDataMessage("fcm-token-12345678901234567890", payload)).rejects.toThrow(
      "Firebase Cloud Messaging credentials are invalid.",
    );
  });
});
