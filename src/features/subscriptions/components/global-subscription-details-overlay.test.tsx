import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import { LocaleProvider } from "@/i18n/locale-provider";
import { GlobalSubscriptionDetailsOverlay } from "@/features/subscriptions/components/global-subscription-details-overlay";
import type { AuthShellUser } from "@/features/auth/auth-types";

const messageMocks = vi.hoisted(() => ({ showMessage: vi.fn() }));

vi.mock("@/components/app-message-provider", () => ({
  useAppMessage: () => ({ showMessage: messageMocks.showMessage }),
}));

vi.mock("@/features/subscriptions/components/use-localized-pricing", () => ({
  formatCurrency: (amount: number, currency: string) => `${currency} ${amount}`,
  getLocalizedPrice: () => null,
  useLocalizedPricing: () => ({ kind: "unavailable" }),
}));

vi.mock("@/features/subscriptions/use-google-play-pricing", () => ({
  getGooglePlayPricingDetails: () => null,
  getGooglePlaySku: () => "basic_monthly",
}));

it("purchases from the global details overlay, closes it, and hands success to the restriction", async () => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn(() => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });

  const purchase = vi.fn(async () => ({ status: "success" }));
  const events: string[] = [];
  const onClose = vi.fn(() => events.push("close-details"));
  const onPurchaseSuccess = vi.fn(() => {
    events.push("close-restriction-and-show-success");
    messageMocks.showMessage("Subscription activated.", "success");
  });
  render(
    <LocaleProvider initialLocale="tr">
      <GlobalSubscriptionDetailsOverlay
        selection={{ plan: "basic", cycle: "monthly" }}
        user={{ id: "user-1" } as AuthShellUser}
        currentPlan="free"
        isTwa
        currencyCode={null}
        googlePlayPricing={{ kind: "unavailable" }}
        purchase={purchase}
        purchaseLoading={false}
        purchaseSupported
        onClose={onClose}
        onPurchaseSuccess={onPurchaseSuccess}
      />
    </LocaleProvider>,
  );

  const details = screen.getByRole("dialog");
  expect(details).toHaveClass("z-[10001]");
  expect(details).toHaveAttribute("data-tutorial-subscription-overlay");
  const fixedHeader = details.querySelector("[data-subscription-details-fixed-header]");
  const scrollArea = details.querySelector("[data-subscription-details-scroll]");
  const fixedCta = details.querySelector("[data-subscription-details-fixed-cta]");
  expect(fixedHeader).not.toBeNull();
  expect(scrollArea).toHaveClass("overflow-y-auto");
  expect(scrollArea).toHaveClass("absolute");
  expect(fixedCta).not.toBeNull();
  expect(fixedHeader?.parentElement).toBe(fixedCta?.parentElement);
  expect(scrollArea?.parentElement).not.toBe(fixedHeader?.parentElement);
  expect(scrollArea?.parentElement).toHaveStyle({
    "--subscription-details-scroll-origin": "0px",
    "--subscription-details-scroll-offset": "0px",
  });
  fireEvent.click(screen.getByRole("button", { name: /ABONE OL/i }));

  await waitFor(() => expect(purchase).toHaveBeenCalledWith("basic_monthly", {
    source: undefined,
    restrictionCode: undefined,
  }));
  await waitFor(() => expect(details).toHaveAttribute("aria-hidden", "true"));
  expect(details).toHaveClass("pointer-events-none");
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());

  expect(onPurchaseSuccess).toHaveBeenCalledOnce();
  expect(events).toEqual(["close-restriction-and-show-success", "close-details"]);
  expect(messageMocks.showMessage).toHaveBeenCalledWith("Subscription activated.", "success");
});
