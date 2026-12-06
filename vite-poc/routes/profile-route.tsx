import { PageHeader } from "@/components/page-header";
import { useAuthSession } from "@/features/auth/auth-client";
import { ProfileDashboard } from "@/features/progress/components/profile-dashboard";
import { useT } from "@/i18n/locale-provider";
import { AuthRequiredRoute } from "./auth-required-route";

export function ProfileRoute() {
  return (
    <AuthRequiredRoute>
      <ProfileContent />
    </AuthRequiredRoute>
  );
}

function ProfileContent() {
  const { user } = useAuthSession();
  const t = useT();

  if (!user) return null;

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <PageHeader title={t("page.profile.title")} description={t("page.profile.description")} />
      <div className="mt-8">
        <ProfileDashboard user={user} />
      </div>
    </section>
  );
}
