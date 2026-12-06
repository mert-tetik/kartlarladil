import { AuthPageShell } from "@/features/auth/components/auth-page-shell";
import { AuthRecoveryRedirect } from "@/features/auth/components/auth-recovery-redirect";
import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";
import { UpdatePasswordForm } from "@/features/auth/components/update-password-form";
import { getSafeNextPath } from "@/features/auth/auth-redirects";
import { AuthRequiredRoute } from "./auth-required-route";
import { useSearchParams } from "react-router";
import { useT } from "@/i18n/locale-provider";
import Link from "next/link";

export function ResetPasswordRoute() {
  const t = useT();
  return (
    <AuthPageShell title={t("auth.reset.title")} description={t("auth.reset.description")}>
      <ResetPasswordForm />
      <div className="mt-6 border-t border-border pt-5 text-sm text-foreground-secondary">
        {t("auth.reset.remembered")} {" "}
        <Link href="/login" className="font-semibold text-foreground">{t("auth.login.title")}</Link>
      </div>
    </AuthPageShell>
  );
}

export function UpdatePasswordRoute() {
  const [searchParams] = useSearchParams();
  const isRecoveryFlow = searchParams.get("recovery") === "1";
  return <UpdatePasswordContent isRecoveryFlow={isRecoveryFlow} />;
}

function UpdatePasswordContent({ isRecoveryFlow }: { isRecoveryFlow: boolean }) {
  const t = useT();
  const content = (
    <AuthPageShell title={t("auth.updatePassword.title")} description={t("auth.updatePassword.description")}>
      <UpdatePasswordForm isRecoveryFlow={isRecoveryFlow} />
      {!isRecoveryFlow ? (
        <div className="mt-6 border-t border-border pt-5 text-sm text-foreground-secondary">
          {t("auth.updatePassword.backToSettings")} {" "}
          <Link href="/account/settings" className="font-semibold text-foreground">{t("page.account.title")}</Link>
        </div>
      ) : null}
    </AuthPageShell>
  );
  return isRecoveryFlow ? content : <AuthRequiredRoute>{content}</AuthRequiredRoute>;
}

export function AuthRecoveryRoute() {
  const [searchParams] = useSearchParams();
  const nextPath = getSafeNextPath(searchParams.get("next"), "/account/update-password");
  return <AuthRecoveryRedirect nextPath={nextPath} />;
}
