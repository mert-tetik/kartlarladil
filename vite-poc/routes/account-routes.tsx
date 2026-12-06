import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonClassName } from "@/components/ui/button";
import { AccountSettingsForm } from "@/features/auth/components/account-settings-form";
import { DeleteAccountForm } from "@/features/auth/components/delete-account-form";
import { useAuthSession } from "@/features/auth/auth-client";
import { NotificationSettingsCard } from "@/features/push/components/notification-settings-card";
import { SubscriptionSettings } from "@/features/subscriptions/components/subscription-settings";
import { useSubscription } from "@/features/subscriptions/subscription-client";
import { useT } from "@/i18n/locale-provider";
import { AuthRequiredRoute } from "./auth-required-route";

export function AccountSettingsRoute() {
  return (
    <AuthRequiredRoute>
      <AccountSettingsContent />
    </AuthRequiredRoute>
  );
}

function AccountSettingsContent() {
  const t = useT();
  const { user } = useAuthSession();
  const { entitlements } = useSubscription();
  if (!user) return null;

  return (
    <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <PageHeader
        title={t("page.account.title")}
        description={t("page.account.description")}
        action={(
          <Link href="/account/update-password" className={buttonClassName("secondary", "sm")}>
            {t("auth.updatePassword.title")}
          </Link>
        )}
      />
      <div className="mt-8 grid gap-6">
        <AccountSettingsForm user={user} />
        <NotificationSettingsCard />
        {entitlements ? (
          <>
            <SubscriptionSettings plan={entitlements.effectivePlan} />
            <DeleteAccountForm email={user.email} hasActiveSubscription={entitlements.effectivePlan !== "free"} />
          </>
        ) : (
          <p role="alert" className="rounded-lg border border-border bg-background-card px-4 py-3 text-sm text-foreground">
            {t("pricing.error.loadFailed")}
          </p>
        )}
      </div>
    </section>
  );
}

export function AccountSubscriptionRoute() {
  return (
    <AuthRequiredRoute>
      <AccountSubscriptionContent />
    </AuthRequiredRoute>
  );
}

function AccountSubscriptionContent() {
  const t = useT();
  const { entitlements } = useSubscription();
  return (
    <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <PageHeader
        title={t("page.accountSubscription.title")}
        description={t("page.accountSubscription.description")}
        action={(
          <Link href="/account/settings" className={buttonClassName("secondary", "sm")}>
            {t("common.back")}
          </Link>
        )}
      />
      <div className="mt-8 grid gap-6">
        {entitlements ? (
          <SubscriptionSettings plan={entitlements.effectivePlan} />
        ) : (
          <p role="alert" className="rounded-lg border border-border bg-background-card px-4 py-3 text-sm text-foreground">
            {t("pricing.error.loadFailed")}
          </p>
        )}
      </div>
    </section>
  );
}
