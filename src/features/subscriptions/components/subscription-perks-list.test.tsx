import { fireEvent, render, screen, within } from "@testing-library/react";
import { LocaleProvider } from "@/i18n/locale-provider";
import { SubscriptionPerksList } from "@/features/subscriptions/components/subscription-perks-list";

function renderPerks(plan: "basic" | "pro") {
  return render(
    <LocaleProvider initialLocale="en">
      <SubscriptionPerksList plan={plan} locale="en" introVisible />
    </LocaleProvider>,
  );
}

describe("SubscriptionPerksList", () => {
  it("keeps the free comparison label in English for Turkish users", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <SubscriptionPerksList plan="basic" locale="tr" introVisible />
      </LocaleProvider>,
    );

    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.queryByText("ÜCRETSİZ")).not.toBeInTheDocument();
    expect(screen.getByRole("list").getAttribute("aria-label")).toMatch(/^Free \/ /);
  });

  it.each([
    ["basic", 11],
    ["pro", 11],
  ] as const)("shows three %s perks first and expands the shared comparison to %i", (plan, totalPerks) => {
    renderPerks(plan);

    const list = screen.getByRole("list");
    const panel = list.closest("[data-subscription-perks-panel]");
    expect(panel).toHaveClass("rounded-3xl", "overflow-hidden");
    const background = panel?.querySelector("[data-subscription-perks-background]");
    expect(background).toHaveClass("bg-[#131313]", "subscription-details-intro-item--enter");
    expect(background).toHaveStyle({ backgroundColor: "rgb(19, 19, 19)", animationDelay: "620ms" });
    const planArt = panel?.querySelector("[data-subscription-plan-art]");
    expect(planArt).toHaveAttribute("data-subscription-plan-art", plan);
    expect(planArt).toHaveAttribute(
      "src",
      expect.stringContaining(plan === "basic" ? "plan-premium-v1.webp" : "plan-pro-v2.webp"),
    );
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    const firstPerkLabel = within(within(list).getAllByRole("listitem")[0]).getByText("Essential card learning");
    expect(firstPerkLabel).toHaveClass("font-sans");
    expect(firstPerkLabel).not.toHaveClass("font-super-water");
    expect(list.querySelectorAll("img")).toHaveLength(3);
    expect(list.querySelector("img")).toHaveAttribute("width", "32");
    expect(list.querySelector("img")).toHaveAttribute("height", "32");
    expect(within(list).getAllByRole("listitem")[0]).not.toHaveClass("flex-1", "overflow-hidden");
    expect(within(list).getAllByRole("listitem")[0]).toHaveStyle({ borderBottomColor: "rgb(0, 0, 0)" });
    const expandButton = screen.getByRole("button", { name: "Show more perks" });
    expect(expandButton).toHaveAttribute("aria-expanded", "false");
    expect(expandButton).toHaveStyle({
      color: plan === "basic" ? "rgb(37, 99, 235)" : "rgb(147, 51, 234)",
    });

    fireEvent.click(screen.getByRole("button", { name: "Show more perks" }));

    expect(within(list).getAllByRole("listitem")).toHaveLength(totalPerks);
    expect(list.querySelectorAll("img")).toHaveLength(totalPerks);
    expect(list.querySelector('img[src*="learned-cards-v2.webp"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Show fewer perks" })).toHaveAttribute("aria-expanded", "true");
    expect(list.querySelector('[data-pricing-perk="essential-learning"]')).toHaveAttribute("data-free-included", "true");
    expect(list.querySelector('[data-pricing-perk="unlimited-ai-practice"]')).toHaveAttribute(
      "data-selected-plan-included",
      plan === "pro" ? "true" : "false",
    );

    fireEvent.click(screen.getByRole("button", { name: "Show fewer perks" }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
  });

  it("animates the perk panel background with the subscription details intro", () => {
    const renderPanel = (introVisible: boolean) => render(
      <LocaleProvider initialLocale="en">
        <SubscriptionPerksList plan="basic" locale="en" introVisible={introVisible} />
      </LocaleProvider>,
    );
    const { rerender } = renderPanel(false);
    const panelBackground = document.querySelector("[data-subscription-perks-background]");

    expect(panelBackground).toHaveClass("subscription-details-intro-item--pending");

    rerender(
      <LocaleProvider initialLocale="en">
        <SubscriptionPerksList plan="basic" locale="en" introVisible />
      </LocaleProvider>,
    );

    expect(panelBackground).toHaveClass("subscription-details-intro-item--enter");
  });
});
