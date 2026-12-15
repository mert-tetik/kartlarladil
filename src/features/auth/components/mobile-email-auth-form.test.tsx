import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MobileEmailAuthForm } from "@/features/auth/components/mobile-email-auth-form";
import { AppMessageProvider } from "@/components/app-message-provider";
import { LocaleProvider } from "@/i18n/locale-provider";
import { loginAction } from "@/features/auth/actions";

vi.mock("@/features/auth/actions", () => ({
  loginAction: vi.fn(async () => ({ status: "idle", message: "" })),
  registerAction: vi.fn(async () => ({ status: "idle", message: "" })),
}));

describe("MobileEmailAuthForm", () => {
  it("shows invalid-credentials responses as a visible global alert", async () => {
    vi.mocked(loginAction).mockResolvedValueOnce({ status: "error", message: "Invalid credentials." });

    render(
      <AppMessageProvider>
        <LocaleProvider initialLocale="en">
          <MobileEmailAuthForm authType="login" onBack={vi.fn()} onToggleAuthType={vi.fn()} />
        </LocaleProvider>
      </AppMessageProvider>,
    );

    fireEvent.change(document.querySelector<HTMLInputElement>('input[name="email"]')!, {
      target: { value: "learner@example.test" },
    });
    fireEvent.change(document.querySelector<HTMLInputElement>('input[name="password"]')!, {
      target: { value: "synthetic-wrong-password" },
    });
    fireEvent.submit(document.querySelector("form")!);

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid credentials.");
  });

  it("uses the same onboarding-aware tutorial return URL for sign-in and registration", () => {
    const { rerender } = render(
      <LocaleProvider initialLocale="tr">
        <MobileEmailAuthForm authType="login" onBack={vi.fn()} onToggleAuthType={vi.fn()} />
      </LocaleProvider>,
    );

    expect(document.querySelector<HTMLInputElement>('input[name="next"]')).toHaveValue(
      "/?mobileTutorial=1",
    );

    rerender(
      <LocaleProvider initialLocale="tr">
        <MobileEmailAuthForm authType="register" onBack={vi.fn()} onToggleAuthType={vi.fn()} />
      </LocaleProvider>,
    );

    expect(document.querySelector<HTMLInputElement>('input[name="next"]')).toHaveValue("/?mobileTutorial=1");
  });

  it("preserves pre-auth onboarding choices in the auth return URL", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <MobileEmailAuthForm
          authType="login"
          nextPath="/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=4"
          onBack={vi.fn()}
          onToggleAuthType={vi.fn()}
        />
      </LocaleProvider>,
    );

    expect(document.querySelector<HTMLInputElement>('input[name="next"]')).toHaveValue(
      "/?mobileTutorial=1&onboardingUi=tr&onboardingLanguage=en&onboardingAvatar=4",
    );
  });

  it("keeps the register button locked until required fields are valid", () => {
    render(
      <LocaleProvider initialLocale="tr">
        <MobileEmailAuthForm
          authType="register"
          onBack={vi.fn()}
          onToggleAuthType={vi.fn()}
        />
      </LocaleProvider>,
    );

    const submitButton = document.querySelector('button[type="submit"]') as HTMLButtonElement;
    const emailInput = document.querySelector('input[name="email"]') as HTMLInputElement;
    const passwordInput = document.querySelector('input[name="password"]') as HTMLInputElement;
    const consentInput = document.querySelector('input[name="consent"]') as HTMLInputElement;

    expect(submitButton).toBeDisabled();

    fireEvent.input(emailInput, { target: { value: "test@example.com" } });
    fireEvent.input(passwordInput, { target: { value: "12345" } });
    fireEvent.click(consentInput);
    expect(submitButton).toBeDisabled();

    fireEvent.input(passwordInput, { target: { value: "123456" } });
    expect(submitButton).toBeEnabled();
  });
});
