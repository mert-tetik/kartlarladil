import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppMessageProvider } from "@/components/app-message-provider";
import { LocaleProvider } from "@/i18n/locale-provider";
import { MobileEmailAuthForm } from "@/features/auth/components/mobile-email-auth-form";

const mocks = vi.hoisted(() => ({ reloadWithinPoc: vi.fn() }));

vi.mock("../../../../vite-poc/compat/http", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../../vite-poc/compat/http")>();
  return { ...actual, reloadWithinPoc: mocks.reloadWithinPoc };
});

vi.mock("@/features/auth/actions", async () => {
  const compatibilityActions = await import("../../../../vite-poc/compat/auth-actions");
  return {
    loginAction: compatibilityActions.loginAction,
    registerAction: compatibilityActions.registerAction,
  };
});

describe("Vite mobile email-auth error flow", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows a versioned API invalid-credentials response in the real login form", async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ message: "Invalid credentials." }),
      { status: 401, headers: { "content-type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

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
    expect(fetchMock).toHaveBeenCalledWith("/api/mobile/v1/auth", expect.objectContaining({
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    }));
  });

  it("reloads the Vite tutorial route after the server reports a successful login", async () => {
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ nextPath: "/?mobileTutorial=1" }),
      { status: 200, headers: { "content-type": "application/json" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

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
      target: { value: "synthetic-correct-password" },
    });
    fireEvent.submit(document.querySelector("form")!);

    await waitFor(() => expect(mocks.reloadWithinPoc).toHaveBeenCalledWith("/?mobileTutorial=1"));
    expect(fetchMock).toHaveBeenCalledWith("/api/mobile/v1/auth", expect.objectContaining({
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    }));
  });
});
