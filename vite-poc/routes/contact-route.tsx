import { useEffect, useState } from "react";
import { ReviewSection } from "@/features/reviews/components/review-section";
import { useAuthSession } from "@/features/auth/auth-client";
import { useT } from "@/i18n/locale-provider";
import { requestNativeApi } from "../compat/http";
import { AuthRequiredRoute } from "./auth-required-route";

interface ExistingReview {
  rating: number;
  comment: string;
}

export function ContactRoute() {
  return (
    <AuthRequiredRoute>
      <ContactContent />
    </AuthRequiredRoute>
  );
}

function ContactContent() {
  const { user } = useAuthSession();
  const t = useT();
  const [existingReview, setExistingReview] = useState<ExistingReview | null>(null);

  useEffect(() => {
    let active = true;
    void requestNativeApi<{ review?: ExistingReview | null }>("/api/native-entry/review")
      .then(({ response, data }) => response.ok ? data : null)
      .then((result) => {
        if (active) setExistingReview(result?.review ?? null);
      })
      .catch(() => {
        if (active) setExistingReview(null);
      });
    return () => { active = false; };
  }, []);

  if (!user) return null;
  return (
    <ReviewSection
      variant="mobile"
      user={user}
      existingReview={existingReview}
      t={{
        title: t("footer.contact"),
        description: t("home.review.description"),
        ratingLabel: t("home.review.ratingLabel"),
        commentLabel: t("home.review.commentLabel"),
        commentPlaceholder: t("home.review.commentPlaceholder"),
        submit: t("home.review.submit"),
        loginRequired: t("home.review.loginRequired"),
        login: t("home.review.login"),
        success: t("home.review.success"),
        error: t("home.review.error"),
        invalidRating: t("home.review.invalidRating"),
        back: t("common.back"),
      }}
    />
  );
}
