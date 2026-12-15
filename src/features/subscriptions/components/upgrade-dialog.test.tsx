import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, vi } from "vitest";
import { UpgradeDialog } from "@/features/subscriptions/components/upgrade-dialog";
import { LocaleProvider } from "@/i18n/locale-provider";
import { formatSuperWaterUppercaseText } from "@/lib/super-water";
import { activateViteOfflineRuntime, setViteNetworkOnline } from "@/lib/vite-offline-runtime";
import { OfflineInteractionGuard } from "../../../../vite-poc/offline-interaction-guard";
import type { ActiveCardLimitDetails } from "@/types/domain";

const mockPush = vi.fn();
const mockRequireAuthAction = vi.fn((action: () => void) => action());
const billingMocks = vi.hoisted(() => ({
  isTwa: false,
  purchase: vi.fn(async () => ({})),
  getProductDetails: vi.fn(async () => ({
    itemId: "basic_monthly",
    price: { value: "4.99", currency: "USD" },
  })),
  showMessage: vi.fn(),
}));
const subscriptionMocks = vi.hoisted(() => ({
  openSubscriptionDetails: vi.fn<(
    selection: { plan: "basic" | "pro"; cycle: "monthly" | "yearly"; ctaLabel?: string },
    options?: { onPurchaseSuccess?: () => void | Promise<void> },
  ) => void>(),
}));
const analyticsMocks = vi.hoisted(() => ({
  trackAnalyticsEvent: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
    push: mockPush,
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
  }),
  usePathname: () => "/",
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/features/auth/auth-client", () => ({
  AuthSessionProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuthSession: () => ({
    user: null,
    refreshProfile: vi.fn(),
    updateProfileField: vi.fn(),
    clearUser: vi.fn(),
    requireAuthAction: mockRequireAuthAction,
  }),
  useRequireAuthAction: () => mockRequireAuthAction,
}));

vi.mock("@/features/install-app/use-twa-mode", () => ({
  useTwaMode: () => billingMocks.isTwa,
}));

vi.mock("@/features/subscriptions/use-google-play-billing", () => ({
  useGooglePlayBilling: () => ({
    purchase: billingMocks.purchase,
    getProductDetails: billingMocks.getProductDetails,
    isLoading: false,
    isSupported: true,
  }),
}));

vi.mock("@/features/subscriptions/subscription-client", () => ({
  useSubscription: () => ({
    entitlements: { effectivePlan: "free" },
    isLoading: false,
    openSubscriptionDetails: subscriptionMocks.openSubscriptionDetails,
  }),
}));

vi.mock("@/components/app-message-provider", () => ({
  useAppMessage: () => ({ showMessage: billingMocks.showMessage }),
}));

vi.mock("@/lib/analytics-events", () => ({
  trackAnalyticsEvent: analyticsMocks.trackAnalyticsEvent,
}));

beforeEach(() => {
  billingMocks.isTwa = false;
  vi.clearAllMocks();
});

function renderDialog(props: {
  open: boolean;
  errorCode: Parameters<typeof UpgradeDialog>[0]["errorCode"];
  activeCardLimitDetails?: ActiveCardLimitDetails | null;
  activeCardLimitDescription?: string;
  overlayClassName?: string;
  onPurchaseSuccess?: () => void | Promise<void>;
}) {
  const onOpenChange = vi.fn();
  const result = render(
    <LocaleProvider initialLocale="tr">
      <UpgradeDialog
        open={props.open}
        errorCode={props.errorCode}
        onOpenChange={onOpenChange}
        activeCardLimitDetails={props.activeCardLimitDetails}
        activeCardLimitDescription={props.activeCardLimitDescription}
        overlayClassName={props.overlayClassName}
        onPurchaseSuccess={props.onPurchaseSuccess}
      />
    </LocaleProvider>,
  );
  return { ...result, onOpenChange };
}

describe("UpgradeDialog", () => {
  it("renders nothing when closed", () => {
    const { container } = renderDialog({ open: false, errorCode: "free_active_card_limit" });

    expect(container.firstChild).toBeNull();
  });

  it("renders nothing when there is no error code", () => {
    const { container } = renderDialog({ open: true, errorCode: null });

    expect(container.firstChild).toBeNull();
  });

  it("shows the active card limit message and opens subscription details", () => {
    renderDialog({ open: true, errorCode: "free_active_card_limit" });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("dialog").parentElement).toHaveAttribute("data-vite-offline-allow-descendants", "true");
    expect(analyticsMocks.trackAnalyticsEvent).toHaveBeenCalledWith(
      "subscription_restriction_opened",
      { restriction_code: "free_active_card_limit" },
    );
    expect(screen.getByRole("heading")).toHaveTextContent(/Aktif öğrenilecek kart kotan doldu/i);
    expect(screen.getByRole("button", { name: /ILK AY ÜCRETSIZ/i })).toHaveAttribute("data-restriction-subscription-details", "basic_monthly");
    expect(screen.getByRole("button", { name: /Kartları öğren/i })).toHaveClass("bg-action-learn");
  });

  it("allows secondary restriction actions offline but blocks only the subscription CTA", async () => {
    activateViteOfflineRuntime();
    setViteNetworkOnline(false);
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    render(
      <LocaleProvider initialLocale="tr">
        <OfflineInteractionGuard />
        <UpgradeDialog open errorCode="free_active_card_limit" onOpenChange={onOpenChange} />
      </LocaleProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Belki sonra" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);

    await user.click(screen.getByRole("button", { name: /ILK AY/i }));
    expect(subscriptionMocks.openSubscriptionDetails).not.toHaveBeenCalled();
    expect(billingMocks.showMessage).toHaveBeenCalledWith(
      "Çevrimdışıyken abone olamazsınız, lütfen internete bağlanın.",
      "error",
    );
  });

  it("shows the monthly price beside the first-month-free label", async () => {
    renderDialog({ open: true, errorCode: "free_active_card_limit" });

    const cta = screen.getByRole("button", { name: /ILK AY/i });
    await waitFor(() => expect(cta.textContent).toMatch(/\/\s*.+\/ay/i));
  });

  it("renders the shared restriction subscription image at the enlarged size", async () => {
    renderDialog({ open: true, errorCode: "free_active_card_limit" });

    await waitFor(() => {
      const cta = document.querySelector<HTMLButtonElement>(
        '[data-restriction-subscription-details="basic_monthly"]',
      );
      expect(cta?.parentElement?.querySelector("img")).toHaveClass("h-6", "w-20", "top-[-24px]");
    });
  });

  it("shows group addition counts when a group hits the active card limit", () => {
    renderDialog({
      open: true,
      errorCode: "free_active_card_limit",
      activeCardLimitDetails: { addedCount: 3, skippedCount: 2 },
    });

    expect(screen.getByText(/3.*2/)).toBeInTheDocument();
  });

  it("allows offline note imports to show their own added and remaining counts", () => {
    renderDialog({
      open: true,
      errorCode: "free_active_card_limit",
      activeCardLimitDetails: { addedCount: 4, skippedCount: 6 },
      activeCardLimitDescription: "4 cards were added. 6 remain saved on this device.",
      overlayClassName: "z-[2100]",
    });

    expect(screen.getByText("4 cards were added. 6 remain saved on this device.")).toBeInTheDocument();
    expect(screen.getByRole("dialog").parentElement).toHaveClass("z-[2100]");
  });

  it("opens subscription details without closing the restriction", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog({
      open: true,
      errorCode: "free_active_card_limit",
    });

    await user.click(screen.getByRole("button", { name: /ILK AY ÜCRETSIZ/i }));

    expect(subscriptionMocks.openSubscriptionDetails).toHaveBeenCalledWith(
      {
        plan: "basic",
        cycle: "monthly",
        ctaLabel: expect.any(String),
        source: "restriction",
        restrictionCode: "free_active_card_limit",
      },
      { onPurchaseSuccess: expect.any(Function) },
    );
    expect(analyticsMocks.trackAnalyticsEvent).toHaveBeenCalledWith(
      "subscription_restriction_details_opened",
      { restriction_code: "free_active_card_limit" },
    );
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("opens Basic monthly details in TWA without purchasing from the restriction", async () => {
    billingMocks.isTwa = true;
    const user = userEvent.setup();
    const onPurchaseSuccess = vi.fn();
    const { onOpenChange } = renderDialog({
      open: true,
      errorCode: "free_active_card_limit",
      onPurchaseSuccess,
    });

    await user.click(screen.getByRole("button", { name: /ILK AY ÜCRETSIZ/i }));

    expect(subscriptionMocks.openSubscriptionDetails).toHaveBeenCalledWith(
      {
        plan: "basic",
        cycle: "monthly",
        ctaLabel: expect.any(String),
        source: "restriction",
        restrictionCode: "free_active_card_limit",
      },
      { onPurchaseSuccess: expect.any(Function) },
    );
    expect(billingMocks.purchase).not.toHaveBeenCalled();
    expect(onPurchaseSuccess).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();

    const onDetailsPurchaseSuccess = subscriptionMocks.openSubscriptionDetails.mock.calls[0]?.[1]?.onPurchaseSuccess;
    expect(onDetailsPurchaseSuccess).toBeTypeOf("function");
    onDetailsPurchaseSuccess?.();
    expect(billingMocks.showMessage).toHaveBeenCalledWith(expect.any(String), "success");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await waitFor(() => expect(onPurchaseSuccess).toHaveBeenCalledOnce());
  });

  it("navigates to the learn page when the learn cards button is clicked", async () => {
    const user = userEvent.setup();
    renderDialog({ open: true, errorCode: "free_active_card_limit" });

    await user.click(screen.getByRole("button", { name: /Kartları öğren/i }));

    expect(mockRequireAuthAction).toHaveBeenCalled();
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/learn?mode=active");
    });
  });

  it("shows the learned card limit message", () => {
    renderDialog({ open: true, errorCode: "free_learned_card_limit" });

    expect(screen.getByRole("heading")).toHaveTextContent(/Öğrenilen kart kotan doldu/i);
  });

  it("shows the learned review subscription message", () => {
    renderDialog({ open: true, errorCode: "learned_review_subscription_required" });

    expect(screen.getByRole("heading")).toHaveTextContent(/abonelik gerekli/i);
    expect(screen.getByRole("button", { name: /ILK AY ÜCRETSIZ/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Belki sonra/i })).toBeInTheDocument();
  });

  it("shows the ai daily limit message", () => {
    renderDialog({ open: true, errorCode: "ai_daily_limit" });

    expect(screen.getByRole("heading")).toHaveTextContent(/Günlük AI mesaj kotan doldu/i);
  });

  it("shows the ai monthly limit message", () => {
    renderDialog({ open: true, errorCode: "ai_monthly_limit" });

    expect(screen.getByRole("heading")).toHaveTextContent(/Aylık AI mesaj kotan doldu/i);
  });

  it("shows the learn page locale lock message without a pricing link", () => {
    renderDialog({ open: true, errorCode: "learn_locale_locked" });

    expect(screen.getByRole("heading")).toHaveTextContent(/Öğren sayfasındayken site dili değiştirilemez/i);
    expect(screen.queryByRole("link", { name: /İLK AY ÜCRETSİZ/i })).not.toBeInTheDocument();
  });

  it("uses Super Water typography for the card and site language mismatch title", () => {
    renderDialog({ open: true, errorCode: "language_match_not_allowed" });

    const title = screen.getByRole("heading");
    expect(title).toHaveClass("font-super-water");
    expect(title).toHaveTextContent(
      formatSuperWaterUppercaseText("tr", "Kart dili ve site dili aynı olamaz"),
    );
  });

  it("shows the already learning card message without a pricing link", () => {
    renderDialog({ open: true, errorCode: "inventory_card_already_active" });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Plan/i })).not.toBeInTheDocument();
  });

  it("shows the already learned card message without a pricing link", () => {
    renderDialog({ open: true, errorCode: "inventory_card_already_learned" });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Plan/i })).not.toBeInTheDocument();
  });

  it("uses the games language message without a swap action", () => {
    renderDialog({ open: true, errorCode: "game_language_match_not_allowed" });

    expect(screen.getByRole("heading")).toHaveTextContent("Oyun dili ve site dili aynı olamaz");
    expect(screen.getByRole("heading")).not.toHaveClass("font-super-water");
    expect(screen.getByRole("dialog")).toHaveClass("bg-brand");
    expect(screen.getByRole("button", { name: "Şimdi değil" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dillerin yerlerini değiştir" })).not.toBeInTheDocument();
  });

  it("closes the dialog when Maybe later is clicked", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog({ open: true, errorCode: "free_active_card_limit" });

    await user.click(screen.getByRole("button", { name: /Belki sonra/i }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes the dialog when maybe later is clicked", async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog({ open: true, errorCode: "free_active_card_limit" });

    await user.click(screen.getByRole("button", { name: /Belki sonra/i }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
