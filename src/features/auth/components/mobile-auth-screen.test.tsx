import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { MobileAuthScreen } from "@/features/auth/components/mobile-auth-screen";
import { LocaleProvider } from "@/i18n/locale-provider";

vi.mock("@/features/auth/components/google-sign-in-button", () => ({
  GoogleSignInButton: ({
    nextPath,
    className,
    iconClassName,
  }: { nextPath: string; className?: string; iconClassName?: string }) => (
    <output
      data-testid="google-login-next-path"
      data-button-class={className}
      data-icon-class={iconClassName}
    >
      {nextPath}
    </output>
  ),
}));

describe("MobileAuthScreen", () => {
  it("shows a white icon-only back action on the Google login screen", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    const { container } = render(
      <LocaleProvider initialLocale="en">
        <MobileAuthScreen onBack={onBack} />
      </LocaleProvider>,
    );

    const backButton = container.querySelector<HTMLButtonElement>("[data-mobile-auth-back]");
    expect(backButton).toBeInTheDocument();
    expect(backButton).toHaveClass("text-white");
    expect(backButton?.childElementCount).toBe(1);
    expect(backButton?.querySelector("svg")).toBeInTheDocument();
    expect(backButton?.querySelector("svg")).toHaveClass("size-9");
    expect(backButton?.querySelector("svg")).toHaveAttribute("stroke-width", "3.5");
    await user.click(backButton!);
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("returns Google sign-ins to the tutorial flow without an offer detour", () => {
    render(
      <LocaleProvider initialLocale="en">
        <MobileAuthScreen />
      </LocaleProvider>,
    );

    const googleButton = screen.getByTestId("google-login-next-path");
    expect(googleButton).toHaveTextContent("/?mobileTutorial=1");
    expect(googleButton).toHaveAttribute("data-button-class", "h-14 text-xl font-bold");
    expect(googleButton).toHaveAttribute("data-icon-class", "size-6");
    expect(screen.getByRole("button", { name: "Use email instead" })).toHaveClass("text-xl");
  });

  it("forwards onboarding selections through the auth redirect", () => {
    render(
      <LocaleProvider initialLocale="en">
        <MobileAuthScreen nextPath="/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=4" />
      </LocaleProvider>,
    );

    expect(screen.getByTestId("google-login-next-path")).toHaveTextContent(
      "/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=4",
    );
  });

  it("shows the selected learning language in large white welcome text", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <MobileAuthScreen learningLanguageCode="ja" />
      </LocaleProvider>,
    );

    const welcomeText = screen.getByText("Kaydol ve Japonca öğrenmeye başla!");
    expect(welcomeText).toHaveClass("text-white", "text-2xl", "font-bold");
  });
});
