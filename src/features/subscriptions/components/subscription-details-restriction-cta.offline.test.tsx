import { render, screen, fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SubscriptionDetailsRestrictionCta } from "@/features/subscriptions/components/subscription-details-restriction-cta";
import { OfflineInteractionGuard } from "../../../../vite-poc/offline-interaction-guard";
import { activateViteOfflineRuntime, setViteNetworkOnline } from "@/lib/vite-offline-runtime";

const mocks = vi.hoisted(() => ({
  showMessage: vi.fn(),
  openSubscriptionDetails: vi.fn(),
}));

vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => <img {...props} /> }));
vi.mock("@/components/app-message-provider", () => ({ useAppMessage: () => ({ showMessage: mocks.showMessage }) }));
vi.mock("@/features/subscriptions/subscription-client", () => ({
  useSubscription: () => ({
    entitlements: { effectivePlan: "free" },
    isLoading: true,
    openSubscriptionDetails: mocks.openSubscriptionDetails,
  }),
}));
vi.mock("@/features/install-app/use-twa-mode", () => ({ useTwaMode: () => false }));
vi.mock("@/features/subscriptions/use-google-play-pricing", () => ({
  getGooglePlayPricingDetails: () => null,
  useGooglePlayPricing: () => null,
}));
vi.mock("@/features/subscriptions/components/use-localized-pricing", () => ({
  formatCurrency: () => "$3",
  getLocalizedPrice: () => null,
  useLocalizedPricing: () => null,
}));
vi.mock("@/i18n/locale-provider", () => ({
  useLocale: () => ({ locale: "tr" }),
  useT: () => (key: string) => key,
}));
vi.mock("@/lib/analytics-events", () => ({ trackAnalyticsEvent: vi.fn() }));

describe("subscription restriction CTA offline behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    activateViteOfflineRuntime();
    setViteNetworkOnline(false);
  });

  it("keeps the purchase control tappable while offline so the shared error is shown", () => {
    render(
      <>
        <OfflineInteractionGuard />
        <SubscriptionDetailsRestrictionCta restrictionCode="free_active_card_limit" />
      </>,
    );

    const button = screen.getByRole("button");
    expect(button).toBeEnabled();
    fireEvent.click(button);

    expect(mocks.showMessage).toHaveBeenCalledWith("offline.subscriptionRequired", "error");
    expect(mocks.openSubscriptionDetails).not.toHaveBeenCalled();
  });

  it("preserves the normal loading lock while online", () => {
    setViteNetworkOnline(true);
    render(<SubscriptionDetailsRestrictionCta restrictionCode="free_active_card_limit" />);

    expect(screen.getByRole("button")).toBeDisabled();
  });
});
