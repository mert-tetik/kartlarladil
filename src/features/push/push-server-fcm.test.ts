import type { PushSubscriptionRecord } from "@/features/push/push-types";

const mocks = vi.hoisted(() => ({
  sendFirebaseDataMessage: vi.fn(),
  sendWebPushNotification: vi.fn(),
}));

vi.mock("@/features/push/firebase-cloud-messaging", () => ({
  sendFirebaseDataMessage: mocks.sendFirebaseDataMessage,
}));
vi.mock("web-push", () => ({ default: { sendNotification: mocks.sendWebPushNotification } }));

import { sendDueInactivityNotifications } from "@/features/push/push-server";

function queryResult(data: unknown) {
  const query: {
    eq: ReturnType<typeof vi.fn>;
    in: ReturnType<typeof vi.fn>;
    then: (resolve: (value: { data: unknown; error: null }) => unknown) => Promise<unknown>;
  } = {
    eq: vi.fn(),
    in: vi.fn(),
    then: (resolve) => Promise.resolve({ data, error: null }).then(resolve),
  };
  query.eq.mockReturnValue(query);
  query.in.mockReturnValue(query);
  return query;
}

describe("inactivity notification transport selection", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("PUSH_CRON_SECRET", "unit-test-only-signing-secret");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.foxiesdeck.com");
    mocks.sendFirebaseDataMessage.mockResolvedValue(undefined);
    mocks.sendWebPushNotification.mockResolvedValue(undefined);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("sends FCM registrations through FCM and records the existing campaign/open-tracking flow", async () => {
    const subscription: PushSubscriptionRecord = {
      id: "subscription-1",
      user_id: "user-1",
      endpoint: "fcm:synthetic-registration-token",
      subscription: { provider: "fcm", token: "synthetic-registration-token" },
      app_surface: "twa_android",
      permission_state: "granted",
      is_active: true,
      last_active_at: "2026-12-01T00:00:00.000Z",
      last_sent_at: null,
      cooldown_until: null,
      last_inactivity_stage: 0,
      created_at: "2026-11-01T00:00:00.000Z",
    };
    const insertedLogs: Record<string, unknown>[] = [];
    const subscriptionUpdates: Record<string, unknown>[] = [];
    const supabase = {
      from(table: string) {
        if (table === "push_subscriptions") {
          return {
            select: () => queryResult([subscription]),
            update: (values: Record<string, unknown>) => {
              subscriptionUpdates.push(values);
              return queryResult(null);
            },
          };
        }
        if (table === "user_profiles") {
          return { select: () => queryResult([{ user_id: "user-1", preferred_ui_locale: "en", push_marketing_enabled: true }]) };
        }
        return {
          insert: async (values: Record<string, unknown>) => {
            insertedLogs.push(values);
            return { error: null };
          },
        };
      },
    };

    const summary = await sendDueInactivityNotifications(supabase as never);

    expect(summary).toMatchObject({ considered: 1, sent: 1, failed: 0, skipped: 0, deactivated: 0 });
    expect(mocks.sendFirebaseDataMessage).toHaveBeenCalledOnce();
    expect(mocks.sendFirebaseDataMessage).toHaveBeenCalledWith(
      "synthetic-registration-token",
      expect.objectContaining({
        targetUrl: "https://www.foxiesdeck.com/",
        tag: expect.stringMatching(/^foxiesdeck-inactivity-[123]$/u),
      }),
    );
    expect(mocks.sendWebPushNotification).not.toHaveBeenCalled();
    expect(insertedLogs).toHaveLength(1);
    expect(insertedLogs[0]).toMatchObject({ user_id: "user-1", status: "sent", push_subscription_id: "subscription-1" });
    expect(subscriptionUpdates).toEqual([expect.objectContaining({ permission_state: "granted", cooldown_until: expect.any(String) })]);
  });
});
