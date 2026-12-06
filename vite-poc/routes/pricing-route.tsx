import { useAuthSession } from "@/features/auth/auth-client";
import { PricingPage } from "@/features/subscriptions/components/pricing-page";

export function PricingRoute() {
  const { user } = useAuthSession();

  // Android has no Vercel edge geo header. PricingPage keeps its existing
  // browser-locale currency fallback until a versioned geo API is added.
  return <PricingPage user={user} currencyCode={null} />;
}
