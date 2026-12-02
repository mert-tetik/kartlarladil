/* eslint-disable @next/next/no-img-element */
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { VOCABULARY_CARDS } from "@/data/cards";
import { AskChatPanel } from "@/features/ask/components/ask-chat-panel";
import { useInventoryStore } from "@/features/inventory/inventory-store";
import { LocaleProvider } from "@/i18n/locale-provider";
import type { LanguageCode } from "@/types/domain";

const { sendTwaAnalyticsEventMock } = vi.hoisted(() => ({
  sendTwaAnalyticsEventMock: vi.fn(),
}));

vi.mock("@/lib/twa-analytics", () => ({
  sendTwaAnalyticsEvent: sendTwaAnalyticsEventMock,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
  }),
}));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/features/subscriptions/components/upgrade-dialog", () => ({
  UpgradeDialog: () => null,
}));

vi.mock("@/features/auth/auth-client", () => ({
  useRequireAuthAction: () => (action: () => void) => action(),
}));

afterEach(() => {
  sendTwaAnalyticsEventMock.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Object.defineProperty(window, "visualViewport", {
    configurable: true,
    value: undefined,
  });
});

describe("AskChatPanel", () => {
  it("uses a black header and a brighter dark composer surface", () => {
    const { container } = renderPanel({ initialTerm: "" });

    expect(container.querySelector("header")).toHaveClass("bg-black");
    expect(container.querySelector("[data-ask-chat-header-content]")).toHaveClass("translate-x-2");
    expect(container.querySelector('[data-chat-composer="bottom"]')).toHaveClass("bg-black");
    expect(container.querySelector("[data-ask-composer-backdrop]")).toHaveClass("relative", "z-10", "bg-black");
    expect(container.querySelector("[data-chat-composer-input='true']")).toHaveClass("bg-neutral-900", "border-neutral-700");
    expect(screen.getByPlaceholderText("Bir şey sor...")).toHaveClass("text-neutral-100", "placeholder:text-neutral-400");
  });

  it("sends the initial term prompt automatically", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes("/api/ask/chat")) {
        return Promise.resolve(new Response("hello means a greeting in English."));
      }

      if (url.includes("/api/ai-practice/translate")) {
        return Promise.resolve(Response.json({ translation: "merhaba", targetLocale: "tr" }));
      }

      return Promise.resolve(new Response(""));
    });

    vi.stubGlobal("fetch", fetchMock);

    renderPanel({ initialTerm: "hello" });

    await waitFor(() => {
      expect(screen.getByText(/hello kelimesini bana anlat/)).toBeInTheDocument();
    });

    expect(await screen.findByText(/hello means a greeting/)).toBeVisible();

    expect(sendTwaAnalyticsEventMock).toHaveBeenCalledWith("fd_ask_completed", {
      params: {
        context_language: "tr",
        initial_term: true,
      },
    });

    const askCalls = fetchMock.mock.calls.filter(([input]) => String(input).includes("/api/ask/chat"));
    expect(askCalls).toHaveLength(1);
  });

  it("sends the selected owned card through the normal Ask prompt flow", async () => {
    const user = userEvent.setup();
    const card = VOCABULARY_CARDS.find((item) => item.language === "en")!;
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
      Promise.resolve(new Response("card answer")),
    );
    vi.stubGlobal("fetch", fetchMock);
    useInventoryStore.setState({
      cards: [{ cardId: card.id, status: "active", correctCount: 0, addedAt: "2026-06-13T00:00:00.000Z" }],
      hydrated: true,
      cloudEnabled: false,
      cloudLoading: false,
      cloudLoadComplete: true,
    });

    renderPanel({ initialTerm: "" });

    await user.click(screen.getByRole("button", { name: "Kart sor" }));
    const picker = await screen.findByRole("dialog", { name: "Sorulacak kartı seç" });
    const grid = picker.querySelector("[data-ask-card-grid]");
    const cardOption = within(picker).getByRole("button", { name: new RegExp(card.term) });

    expect(grid).toHaveClass("grid-cols-2");
    expect(cardOption.parentElement?.querySelector("[data-card-face]")).toHaveAttribute("data-card-face", "front");
    expect(cardOption.parentElement?.querySelector('[data-testid="card-term"]')).toHaveTextContent(card.term);

    await user.click(cardOption);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/ask/chat",
        expect.objectContaining({
          method: "POST",
          body: expect.stringContaining(card.term),
        }),
      );
    });

    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const payload = JSON.parse(String(request.body));
    expect(payload.messages[0].content).toBe(`${card.term} kelimesini bana anlat ve örnekler ver.`);
    expect(payload.contextLanguage).toBe(card.language);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("allows the user to send a follow-up question", async () => {
    const user = userEvent.setup();
    let callCount = 0;

    vi.stubGlobal("fetch", () => {
      callCount += 1;
      return Promise.resolve(new Response(`answer ${callCount}`));
    });

    const { container } = renderPanel({ initialTerm: "" });

    const input = screen.getByPlaceholderText(/Bir/);
    await user.type(input, "give me a synonym");
    await user.click(screen.getByRole("button", { name: "Gönder" }));

    expect(await screen.findByText("answer 1")).toBeVisible();
    const messageActions = container.querySelector("[data-ask-message-actions]");
    expect(messageActions).toHaveClass("text-white");
    expect(Array.from(messageActions?.querySelectorAll("button") ?? []).every((button) => button.classList.contains("text-white"))).toBe(true);
  });

  it("shows the empty-state copy without suggestions over the generated orange background", () => {
    const { container } = renderPanel({ initialTerm: "" });
    const emptyState = container.querySelector("[data-ask-chat-empty-state]");
    const background = container.querySelector("[data-ask-chat-background]");

    expect(emptyState).toBeInTheDocument();
    expect(emptyState?.querySelector("button")).toBeNull();
    expect(background).toHaveStyle({
      backgroundImage: expect.stringContaining("/ai-chat-backgrounds/ask-orange-3d-checker-background.webp"),
    });
  });

  it("sends an interim microphone transcript when recording stops", async () => {
    const user = userEvent.setup();
    const recognition = installSpeechRecognitionMock();

    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("voice answer"))));

    renderPanel({ initialTerm: "" });

    await waitFor(() => expect(screen.getByRole("button", { name: "Mikrofonu başlat" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Mikrofonu başlat" }));
    expect(recognition.instance?.start).toHaveBeenCalledTimes(1);

    act(() => {
      recognition.instance?.onresult?.(makeSpeechResultEvent("sesli merhaba", false));
    });

    await user.click(screen.getByRole("button", { name: "Kaydı durdur" }));
    expect(await screen.findByText("sesli merhaba")).toBeVisible();
    expect(await screen.findByText("voice answer")).toBeVisible();
  });

  it("keeps the composer docked at the bottom without fixed positioning when the viewport shrinks", () => {
    const keyboard = installMobileKeyboardEnvironment({ viewportHeight: 844 });

    const { container } = renderPanel({ initialTerm: "" });
    const composer = container.querySelector('[data-chat-composer]') as HTMLFormElement;

    expect(composer).toHaveAttribute("data-chat-composer", "bottom");

    act(() => {
      keyboard.setViewportHeight(500);
    });

    expect(composer).toHaveAttribute("data-chat-composer", "bottom");
    expect(composer).not.toHaveClass("fixed");
    expect(composer.style.top).toBe("");
    expect(composer.style.transform).toBe("");
  });
});

function renderPanel({
  initialTerm,
  contextLanguage,
}: {
  initialTerm: string;
  contextLanguage?: LanguageCode;
}) {
  return render(
    <LocaleProvider initialLocale="tr">
      <AskChatPanel contextLanguage={contextLanguage} initialTerm={initialTerm} />
    </LocaleProvider>,
  );
}

function installSpeechRecognitionMock() {
  const recognition: {
    instance: MockSpeechRecognition | null;
  } = { instance: null };

  class MockSpeechRecognition {
    lang = "";
    continuous = false;
    interimResults = false;
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onresult: ((event: ReturnType<typeof makeSpeechResultEvent>) => void) | null = null;
    start = vi.fn();
    stop = vi.fn(() => this.onend?.());

    constructor() {
      recognition.instance = this;
    }
  }

  vi.stubGlobal("webkitSpeechRecognition", MockSpeechRecognition);

  return recognition;
}

function makeSpeechResultEvent(transcript: string, isFinal: boolean) {
  return {
    resultIndex: 0,
    results: [
      {
        0: { transcript },
        isFinal,
      },
    ],
  };
}

function installMobileKeyboardEnvironment({
  innerHeight = 844,
  viewportHeight,
}: {
  innerHeight?: number;
  viewportHeight: number;
}) {
  const listeners = {
    resize: new Set<() => void>(),
    scroll: new Set<() => void>(),
  };
  const visualViewport = {
    height: viewportHeight,
    offsetTop: 0,
    addEventListener: vi.fn((event: "resize" | "scroll", listener: () => void) => {
      listeners[event].add(listener);
    }),
    removeEventListener: vi.fn((event: "resize" | "scroll", listener: () => void) => {
      listeners[event].delete(listener);
    }),
  };

  vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
    matches: query === "(max-width: 1023px)",
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));

  Object.defineProperty(window, "innerHeight", {
    configurable: true,
    value: innerHeight,
  });
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 390,
  });
  Object.defineProperty(window, "scrollTo", {
    configurable: true,
    value: vi.fn(),
  });
  Object.defineProperty(window, "visualViewport", {
    configurable: true,
    value: visualViewport,
  });

  return {
    setViewportHeight(nextHeight: number) {
      visualViewport.height = nextHeight;
      listeners.resize.forEach((listener) => listener());
    },
  };
}
