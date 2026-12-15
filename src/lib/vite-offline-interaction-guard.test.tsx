import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { FormEvent, ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTutorialStore } from "@/features/tutorial/tutorial-store";
import { activateViteOfflineRuntime, isViteNetworkOnline, setViteNetworkOnline } from "@/lib/vite-offline-runtime";
import { OfflineInteractionGuard } from "../../vite-poc/offline-interaction-guard";

const mocks = vi.hoisted(() => ({
  showMessage: vi.fn(),
  hasNativeCapability: vi.fn(() => false),
  requestNativeCapability: vi.fn(),
}));

vi.mock("@/components/app-message-provider", () => ({
  useAppMessage: () => ({ showMessage: mocks.showMessage }),
}));

vi.mock("@/i18n/locale-provider", () => ({
  useT: () => (key: string) => key,
}));

vi.mock("@/lib/native-capability-bridge", () => ({
  hasNativeCapability: mocks.hasNativeCapability,
  requestNativeCapability: mocks.requestNativeCapability,
}));

function CurrentPath() {
  return <output data-testid="current-path">{useLocation().pathname}</output>;
}

function renderInRouter(ui: ReactNode, initialEntries = ["/"]) {
  return render(<MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>);
}

describe("Vite offline interaction guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hasNativeCapability.mockReturnValue(false);
    mocks.requestNativeCapability.mockReset();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    activateViteOfflineRuntime();
    setViteNetworkOnline(false);
  });

  afterEach(() => {
    useTutorialStore.getState().reset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps an online user interactive while the first reachability request is pending", async () => {
    let resolveProbe!: (response: { ok: boolean; json: () => Promise<{ reachable: boolean }> }) => void;
    const fetchMock = vi.fn(() => new Promise((resolve) => { resolveProbe = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    setViteNetworkOnline(true);
    const onClick = vi.fn();

    renderInRouter(
      <>
        <OfflineInteractionGuard />
        <button onClick={onClick}>Online action</button>
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Online action" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(mocks.showMessage).not.toHaveBeenCalled();

    resolveProbe({ ok: true, json: async () => ({ reachable: true }) });
    await waitFor(() => expect(isViteNetworkOnline()).toBe(true));
  });

  it("does not classify an online browser as offline when the app reachability endpoint fails", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    setViteNetworkOnline(true);
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("temporary endpoint failure"));
    vi.stubGlobal("fetch", fetchMock);

    renderInRouter(<OfflineInteractionGuard />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(isViteNetworkOnline()).toBe(true);
  });

  it("trusts a successful app reachability probe even when navigator.onLine is false", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ reachable: true }) });
    vi.stubGlobal("fetch", fetchMock);

    renderInRouter(<OfflineInteractionGuard />);
    await waitFor(() => expect(isViteNetworkOnline()).toBe(true));
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("confirms offline only after two failed probes agree with the browser offline signal", async () => {
    setViteNetworkOnline(true);
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("offline"));
    vi.stubGlobal("fetch", fetchMock);
    renderInRouter(<OfflineInteractionGuard />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(isViteNetworkOnline()).toBe(true);
    window.dispatchEvent(new Event("offline"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(isViteNetworkOnline()).toBe(false));
  });

  it("checks the connection on a one-second interval", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("offline"));
    vi.stubGlobal("fetch", fetchMock);
    renderInRouter(<OfflineInteractionGuard />);

    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("uses Android validated-internet status and avoids the HTTP probe when it is online", async () => {
    mocks.hasNativeCapability.mockReturnValue(true);
    mocks.requestNativeCapability.mockResolvedValue(true);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderInRouter(<OfflineInteractionGuard />);
    await waitFor(() => expect(isViteNetworkOnline()).toBe(true));
    expect(mocks.requestNativeCapability).toHaveBeenCalledWith("network", "hasValidatedInternet");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("polls Android's validated-internet status every second", async () => {
    vi.useFakeTimers();
    mocks.hasNativeCapability.mockReturnValue(true);
    mocks.requestNativeCapability.mockResolvedValue(true);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderInRouter(<OfflineInteractionGuard />);

    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(mocks.requestNativeCapability).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });

    expect(mocks.requestNativeCapability).toHaveBeenCalledTimes(2);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to the app reachability check when the Android network bridge stalls", async () => {
    vi.useFakeTimers();
    mocks.hasNativeCapability.mockReturnValue(true);
    mocks.requestNativeCapability.mockReturnValue(new Promise(() => {}));
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ reachable: true }) });
    vi.stubGlobal("fetch", fetchMock);

    renderInRouter(<OfflineInteractionGuard />);
    await act(async () => { await vi.advanceTimersByTimeAsync(750); });

    expect(mocks.requestNativeCapability).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(isViteNetworkOnline()).toBe(true);

    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(mocks.requestNativeCapability).toHaveBeenCalledOnce();
    expect(isViteNetworkOnline()).toBe(true);
  });

  it("lets a successful HTTP reachability check override Android's stale offline signal", async () => {
    mocks.hasNativeCapability.mockReturnValue(true);
    mocks.requestNativeCapability.mockResolvedValue(false);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ reachable: true }) });
    vi.stubGlobal("fetch", fetchMock);

    renderInRouter(<OfflineInteractionGuard />);
    await waitFor(() => expect(isViteNetworkOnline()).toBe(true));
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("does not mark a slow but successful mobile connection offline during the one-second checks", async () => {
    vi.useFakeTimers();
    mocks.hasNativeCapability.mockReturnValue(true);
    mocks.requestNativeCapability.mockResolvedValue(false);
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        resolve({ ok: true, json: async () => ({ reachable: true }) });
      }, 1_500);
      init?.signal?.addEventListener("abort", () => {
        window.clearTimeout(timeout);
        reject(new DOMException("Aborted", "AbortError"));
      }, { once: true });
    }));
    vi.stubGlobal("fetch", fetchMock);
    setViteNetworkOnline(true);
    const view = renderInRouter(<OfflineInteractionGuard />);

    await act(async () => { await vi.advanceTimersByTimeAsync(2_200); });
    expect(isViteNetworkOnline()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("blocks ordinary actions without disabling them and shows the shared error message", () => {
    const onClick = vi.fn();
    renderInRouter(
      <>
        <OfflineInteractionGuard />
        <button onClick={onClick}>Online action</button>
      </>,
    );

    const button = screen.getByRole("button", { name: "Online action" });
    expect(button).not.toBeDisabled();
    fireEvent.click(button);

    expect(onClick).not.toHaveBeenCalled();
    expect(mocks.showMessage).toHaveBeenCalledWith("offline.featureUnavailable", "error");
  });

  it("retries reachability immediately when the connection returns during a stale probe", async () => {
    let resolveFirstProbe!: (response: { ok: boolean; json: () => Promise<{ reachable: boolean }> }) => void;
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirstProbe = resolve; }))
      .mockResolvedValueOnce({ ok: true, json: async () => ({ reachable: true }) });
    vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    setViteNetworkOnline(true);
    const onClick = vi.fn();
    renderInRouter(
      <>
        <OfflineInteractionGuard />
        <button onClick={onClick}>Online action</button>
      </>,
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    window.dispatchEvent(new Event("offline"));
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    window.dispatchEvent(new Event("online"));
    resolveFirstProbe({ ok: true, json: async () => ({ reachable: true }) });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(isViteNetworkOnline()).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Online action" }));

    expect(onClick).toHaveBeenCalledOnce();
    expect(mocks.showMessage).not.toHaveBeenCalled();
  });

  it("allows explicitly permitted offline controls but blocks explicit online-only actions", () => {
    const onAllowedClick = vi.fn();
    const onTranslationClick = vi.fn();
    renderInRouter(
      <>
        <OfflineInteractionGuard />
        <section data-vite-offline-allow-descendants="true">
          <button onClick={onAllowedClick}>Card filter</button>
          <button data-vite-offline-message="translation" onClick={onTranslationClick}>Translate</button>
        </section>
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Card filter" }));
    fireEvent.click(screen.getByRole("button", { name: "Translate" }));

    expect(onAllowedClick).toHaveBeenCalledOnce();
    expect(onTranslationClick).not.toHaveBeenCalled();
    expect(mocks.showMessage).toHaveBeenCalledWith("offline.translationRequired", "error");
  });

  it("keeps secondary restriction actions usable while showing a subscription-specific error for the purchase action", () => {
    const onClose = vi.fn();
    const onPurchase = vi.fn();
    renderInRouter(
      <>
        <OfflineInteractionGuard />
        <section data-vite-offline-allow-descendants="true">
          <button onClick={onClose}>Maybe later</button>
          <button data-vite-offline-message="subscription" onClick={onPurchase}>Subscribe</button>
        </section>
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Maybe later" }));
    fireEvent.click(screen.getByRole("button", { name: "Subscribe" }));

    expect(onClose).toHaveBeenCalledOnce();
    expect(onPurchase).not.toHaveBeenCalled();
    expect(mocks.showMessage).toHaveBeenCalledWith("offline.subscriptionRequired", "error");
  });

  it("keeps intro controls available but blocks Google/email authentication with its localized error", () => {
    const onContinue = vi.fn();
    const onSubmit = vi.fn();
    renderInRouter(
      <>
        <OfflineInteractionGuard />
        <section data-vite-offline-allow-descendants="true">
          <button onClick={onContinue}>Continue intro</button>
          <form data-vite-offline-message="auth" onSubmit={onSubmit}>
            <button type="submit">Sign in</button>
          </form>
        </section>
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Continue intro" }));
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(onContinue).toHaveBeenCalledOnce();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(mocks.showMessage).toHaveBeenCalledWith("offline.authRequired", "error");
  });

  it("allows the local pre-auth onboarding submit while offline", () => {
    const onSubmit = vi.fn((event: FormEvent<HTMLFormElement>) => event.preventDefault());
    renderInRouter(
      <>
        <OfflineInteractionGuard />
        <form data-vite-offline-allow-submit="true" onSubmit={onSubmit}>
          <button type="submit">Continue onboarding</button>
        </form>
      </>,
    );

    mocks.showMessage.mockClear();
    fireEvent.submit(screen.getByRole("button", { name: "Continue onboarding" }).closest("form")!);

    expect(onSubmit).toHaveBeenCalledOnce();
    expect(mocks.showMessage).not.toHaveBeenCalled();
  });

  it("redirects an offline user from a normal page to landing and shows the connection popup once", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    setViteNetworkOnline(true);
    renderInRouter(
      <>
        <OfflineInteractionGuard />
        <CurrentPath />
      </>,
      ["/learn"],
    );

    act(() => setViteNetworkOnline(false));

    await waitFor(() => expect(screen.getByTestId("current-path")).toHaveTextContent("/"));
    expect(mocks.showMessage).toHaveBeenCalledTimes(1);
    expect(mocks.showMessage).toHaveBeenCalledWith("offline.connectionLost", "error");
  });

  it("does not navigate when the user is already on landing", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    setViteNetworkOnline(true);
    renderInRouter(
      <>
        <OfflineInteractionGuard />
        <CurrentPath />
      </>,
    );

    act(() => setViteNetworkOnline(false));

    await waitFor(() => expect(mocks.showMessage).toHaveBeenCalledWith("offline.connectionLost", "error"));
    expect(screen.getByTestId("current-path")).toHaveTextContent("/");
    expect(mocks.showMessage).toHaveBeenCalledTimes(1);
  });

  it.each(["/login", "/register/preferences", "/auth/callback"])(
    "keeps auth flow %s on screen when connectivity is lost",
    async (path) => {
      Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
      setViteNetworkOnline(true);
      renderInRouter(
        <>
          <OfflineInteractionGuard />
          <CurrentPath />
        </>,
        [path],
      );

      act(() => setViteNetworkOnline(false));

      await waitFor(() => expect(mocks.showMessage).toHaveBeenCalledWith("offline.connectionLost", "error"));
      expect(screen.getByTestId("current-path")).toHaveTextContent(path);
      expect(mocks.showMessage).toHaveBeenCalledTimes(1);
    },
  );

  it("keeps tutorial buttons and submit interactions usable offline on landing", () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    setViteNetworkOnline(true);
    useTutorialStore.getState().activate();
    const onClick = vi.fn();
    const onSubmit = vi.fn((event: FormEvent<HTMLFormElement>) => event.preventDefault());
    renderInRouter(
      <>
        <OfflineInteractionGuard />
        <button onClick={onClick}>Tutorial target</button>
        <form onSubmit={onSubmit}>
          <button type="submit">Tutorial continue</button>
        </form>
      </>,
    );

    act(() => setViteNetworkOnline(false));
    mocks.showMessage.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Tutorial target" }));
    fireEvent.submit(screen.getByRole("button", { name: "Tutorial continue" }).closest("form")!);

    expect(onClick).toHaveBeenCalledOnce();
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(mocks.showMessage).not.toHaveBeenCalled();
  });
});
