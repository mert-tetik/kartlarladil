/* eslint-disable @next/next/no-img-element */
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { getAiPracticeCharacters } from "@/features/ai-practice/ai-practice-data";
import { getAiPracticeScenarios } from "@/features/ai-practice/ai-practice-scenarios";
import { AiPracticeChatPanel } from "@/features/ai-practice/components/ai-practice-chat-panel";
import { LocaleProvider } from "@/i18n/locale-provider";
import { playSoundEffect } from "@/lib/sound-effects";
import { vibrate } from "@/lib/vibration";

const { sendTwaAnalyticsEventMock, rewardScatterPropsMock, vibrateMock } = vi.hoisted(() => ({
  sendTwaAnalyticsEventMock: vi.fn(),
  rewardScatterPropsMock: vi.fn(),
  vibrateMock: vi.fn(),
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
  default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => (
    <img src={src} alt={alt} className={className} />
  ),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className, onClick, "aria-label": ariaLabel }: {
    href: string;
    children: React.ReactNode;
    className?: string;
    onClick?: React.MouseEventHandler<HTMLAnchorElement>;
    "aria-label"?: string;
  }) => (
    <a href={href} className={className} onClick={onClick} aria-label={ariaLabel}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/sound-effects", () => ({
  playSoundEffect: vi.fn(),
}));

vi.mock("@/lib/vibration", () => ({
  vibrate: vibrateMock,
}));

vi.mock("@/features/ai-practice/components/audio-visualizer", () => ({
  AudioVisualizer: ({ analyser }: { analyser: AnalyserNode | null }) => (
    <div data-testid="audio-visualizer" data-analyser-ready={String(Boolean(analyser))} />
  ),
}));

vi.mock("@/features/progress/components/reward-scatter", () => ({
  RewardScatter: (props: unknown) => {
    rewardScatterPropsMock(props);
    return null;
  },
}));

vi.mock("@/features/progress/components/main-points-display", () => ({
  MainPointsDisplay: ({ value, targetRef, pulse }: {
    value: string;
    targetRef?: React.Ref<HTMLSpanElement>;
    pulse?: number;
  }) => (
    <div data-main-points-display data-pulse={pulse}>
      <span ref={targetRef}>{value}</span>
    </div>
  ),
}));

vi.mock("@/features/progress/components/reward-gem-hud", () => ({
  RewardGemHud: ({ hudRole }: { hudRole?: string }) => (
    <div data-reward-gem-hud data-reward-gem-hud-role={hudRole} />
  ),
}));

vi.mock("@/features/progress/progress-client", () => ({
  useProgressStats: () => ({ stats: { totalPoints: 100 }, refreshStats: vi.fn() }),
}));

vi.mock("@/features/subscriptions/components/upgrade-dialog", () => ({
  UpgradeDialog: () => null,
}));

const testCharacter = getAiPracticeCharacters()[0]!;
const initialMediaDevicesDescriptor = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");

afterEach(() => {
  sendTwaAnalyticsEventMock.mockReset();
  rewardScatterPropsMock.mockReset();
  vibrateMock.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Object.defineProperty(window, "visualViewport", {
    configurable: true,
    value: undefined,
  });
  if (initialMediaDevicesDescriptor) {
    Object.defineProperty(navigator, "mediaDevices", initialMediaDevicesDescriptor);
  } else {
    Reflect.deleteProperty(navigator, "mediaDevices");
  }
});

describe("AiPracticeChatPanel", () => {
  it("keeps messages in a fixed scroll area with the compact header and message actions", async () => {
    const user = userEvent.setup();

    vi.stubGlobal("fetch", makeFetchMock({ chatText: "hey, nice to meet you" }));

    const { container } = renderPanel();

    expect(container.querySelector("header")).toHaveClass("bg-black");
    expect(container.querySelector('[data-chat-composer="bottom"]')).toHaveClass("bg-black");
    expect(container.querySelector("[data-chat-composer-input='true']")).toHaveClass("bg-neutral-900", "border-neutral-700");
    expect(screen.getByPlaceholderText("Write your message...")).toHaveClass("text-neutral-100", "placeholder:text-neutral-400");

    expect(container.querySelector('[data-ai-chat-scroll="true"]')).toHaveClass("overflow-y-auto");

    await sendMessage(user, "hello");

    expect(await screen.findByText("hey, nice to meet you")).toBeVisible();
    expect(screen.getAllByAltText("Clara")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Translate" }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole("button", { name: "Speak message" }).length).toBeGreaterThanOrEqual(2);
  });

  it("puts the navbar-style back link at the start of the character header", () => {
    const { container } = renderPanel();
    const header = container.querySelector("header");
    const backLink = screen.getByRole("link", { name: "Back" });

    expect(backLink).toHaveAttribute("href", "/ai-practice/en");
    expect(backLink).toHaveClass("size-10");
    expect(header?.firstElementChild).toBe(backLink);
  });

  it("tracks a completed AI practice exchange without sending message text", async () => {
    const user = userEvent.setup();

    vi.stubGlobal("fetch", makeFetchMock({ chatText: "safe response" }));

    renderPanel();
    await sendMessage(user, "private message text");
    expect(await screen.findByText("safe response")).toBeVisible();

    expect(sendTwaAnalyticsEventMock).toHaveBeenCalledWith("fd_ai_practice_message", {
      params: {
        language: "en",
        character_id: testCharacter.id,
        mode: "character",
        tier: "A1",
      },
    });
    expect(JSON.stringify(sendTwaAnalyticsEventMock.mock.calls)).not.toContain("private message text");
  });

  it("zooms the chat portrait inside its circle and gives the tier its own color without a surface", () => {
    renderPanel();

    const portrait = screen.getByAltText("Clara");
    const tier = screen.getByText("A1");

    expect(portrait).toHaveClass("scale-[2]", "object-top");
    expect(tier).toHaveClass("text-[var(--tier-a1-text)]");
    expect(tier).not.toHaveClass("bg-background-muted");
  });

  it("uses a situation-specific atmosphere while showing the profession", () => {
    const scenario = getAiPracticeScenarios()[0]!;
    const character = getAiPracticeCharacters().find((item) => item.id === scenario.characterId)!;

    const { container } = render(
      <LocaleProvider initialLocale="en">
        <AiPracticeChatPanel
          character={character}
          initialOpeningLine="Hi there! Welcome in. Are you ready to order?"
          language="en"
          scenario={scenario}
        />
      </LocaleProvider>,
    );

    const atmosphere = container.querySelector(`[data-ai-scenario-background="${scenario.id}"]`);

    expect(atmosphere).toBeInTheDocument();
    expect(atmosphere).toHaveStyle({ backgroundImage: expect.stringContaining("linear-gradient") });
    expect(screen.getByRole("heading", { name: "Order at a restaurant" })).toBeVisible();
    expect(screen.getByAltText("Restaurant server")).toBeVisible();
    expect(screen.getByAltText("Restaurant server")).toHaveAttribute(
      "src",
      "/ai-characters/scenarios/restaurant-order-v2.webp",
    );
  });

  it("shows situation feedback and reuses cached help suggestions without auto-sending", async () => {
    const user = userEvent.setup();
    const scenario = getAiPracticeScenarios()[0]!;
    const character = getAiPracticeCharacters().find((item) => item.id === scenario.characterId)!;
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) as { requestType?: string } : null;

      if (url.includes("/api/ai-practice/score")) {
        return Promise.resolve(Response.json({ points: 0 }));
      }

      if (body?.requestType === "help") {
        return Promise.resolve(Response.json({ suggestions: ["Could I see the menu, please?", "Do you have a table by the window?"] }));
      }

      return Promise.resolve(Response.json({
        reply: "Of course. I can show you a quieter table.",
        evaluation: {
          tier: "green",
          explanation: "Yanıtın duruma uygun ve anlaşılır.",
          suggestedReply: "Could we sit by the window, please?",
        },
      }));
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <LocaleProvider initialLocale="en">
        <AiPracticeChatPanel
          character={character}
          initialOpeningLine="Good evening. How many people are dining today?"
          language="en"
          scenario={scenario}
        />
      </LocaleProvider>,
    );

    await sendMessage(user, "A table for two, please.");
    expect(await screen.findByText("Of course. I can show you a quieter table.")).toBeVisible();
    expect(await screen.findByText("On-track reply")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Show reply feedback" }));
    expect(screen.getByText("Yanıtın duruma uygun ve anlaşılır.")).toBeVisible();

    const helpButton = screen.getByRole("button", { name: "Ask for help" });
    expect(helpButton).toHaveClass("-top-3");
    await user.click(helpButton);
    expect(await screen.findByRole("menuitem", { name: "Could I see the menu, please?" })).toBeVisible();

    await user.click(screen.getByRole("menuitem", { name: "Could I see the menu, please?" }));
    expect(screen.getByPlaceholderText("Write your message...")).toHaveValue("Could I see the menu, please?");

    await user.click(screen.getByRole("button", { name: "Ask for help" }));
    expect(screen.getByRole("menuitem", { name: "Do you have a table by the window?" })).toBeVisible();
    expect(fetchMock.mock.calls.filter(([input, init]) => {
      if (!String(input).includes("/api/ai-practice/chat")) return false;
      const body = (init as RequestInit | undefined)?.body;
      return body ? JSON.parse(String(body)).requestType === "help" : false;
    })).toHaveLength(1);
  });

  it("brings feedback and on-demand help into normal character practice", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url.includes("/api/ai-practice/score")) {
        return Promise.resolve(Response.json({
          points: 0,
          evaluation: {
            tier: "green",
            explanation: "Your reply sounds natural.",
            suggestedReply: "That sounds fun. What happened next?",
          },
        }));
      }

      if (url.includes("/api/ai-practice/chat")) {
        const body = init?.body ? JSON.parse(String(init.body)) as { requestType?: string } : null;
        if (body?.requestType === "help") {
          return Promise.resolve(Response.json({ suggestions: ["I went with a friend."] }));
        }
        return Promise.resolve(new Response("That sounds like a good weekend."));
      }

      return Promise.resolve(Response.json({}));
    });

    vi.stubGlobal("fetch", fetchMock);
    renderPanel();

    await sendMessage(user, "I went to the beach.");
    expect(await screen.findByText("On-track reply")).toBeVisible();

    const feedbackToggle = screen.getByRole("button", { name: "Show reply feedback" });
    expect(feedbackToggle.parentElement?.parentElement).toHaveClass("text-white");
    expect(feedbackToggle.querySelector("span")).toHaveClass("bg-white");
    await user.click(feedbackToggle);
    expect(await screen.findByText("Your reply sounds natural.")).toBeVisible();

    const translateButton = screen.getAllByRole("button", { name: "Translate" })[0]!;
    expect(translateButton.parentElement).toHaveClass("text-white");

    await user.click(screen.getByRole("button", { name: "Ask for help" }));
    expect(await screen.findByRole("menuitem", { name: "I went with a friend." })).toBeVisible();
    await user.click(screen.getByRole("menuitem", { name: "I went with a friend." }));
    expect(screen.getByPlaceholderText("Write your message...")).toHaveValue("I went with a friend.");

    const helpCall = fetchMock.mock.calls.find(([input, init]) => {
      if (!String(input).includes("/api/ai-practice/chat")) return false;
      return JSON.parse(String(init?.body)).requestType === "help";
    });
    expect(JSON.parse(String(helpCall?.[1]?.body))).toMatchObject({ mode: "character", requestType: "help" });

    const scoreCall = fetchMock.mock.calls.find(([input, init]) =>
      String(input).includes("/api/ai-practice/score") &&
      JSON.parse(String(init?.body)).awardPoints === false,
    );
    expect(JSON.parse(String(scoreCall?.[1]?.body))).toMatchObject({ awardPoints: false, includeEvaluation: true, uiLocale: "en" });
  });

  it("translates a message once and reuses the cached translation", async () => {
    const user = userEvent.setup();
    const fetchMock = makeFetchMock({ chatText: "how are you", translation: "nasılsın" });

    vi.stubGlobal("fetch", fetchMock);

    renderPanel();
    await sendMessage(user, "hello");
    await screen.findByText("how are you");

    const translateButton = screen.getAllByRole("button", { name: "Translate" })[1]!;

    await user.click(translateButton);
    expect(await screen.findByText("nasılsın")).toBeVisible();

    await user.click(translateButton);

    const translateCalls = fetchMock.mock.calls.filter(([input]) => String(input).includes("/api/ai-practice/translate"));

    expect(translateCalls).toHaveLength(1);
  });

  it("speaks a message with the practice language", async () => {
    const user = userEvent.setup();
    const speak = vi.fn();
    const cancel = vi.fn();

    class MockSpeechSynthesisUtterance {
      lang = "";
      rate = 1;
      voice: SpeechSynthesisVoice | null = null;

      constructor(public text: string) {}
    }

    vi.stubGlobal("SpeechSynthesisUtterance", MockSpeechSynthesisUtterance);
    vi.stubGlobal("speechSynthesis", {
      cancel,
      getVoices: vi.fn(() => [{ lang: "en-US" }]),
      speak,
    });
    vi.stubGlobal("fetch", makeFetchMock({ chatText: "hi there" }));

    renderPanel();
    await sendMessage(user, "hello");
    await screen.findByText("hi there");
    await user.click(screen.getAllByRole("button", { name: "Speak message" })[2]!);

    expect(cancel).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledTimes(1);

    const utterance = speak.mock.calls[0]![0] as SpeechSynthesisUtterance;

    expect(utterance.text).toBe("hi there");
    expect(utterance.lang).toBe("en-US");
  });

  it("sends an interim microphone transcript as a message when recording stops", async () => {
    const user = userEvent.setup();
    const fetchMock = makeFetchMock({ chatText: "voice answer" });
    const recognition = installSpeechRecognitionMock();

    vi.stubGlobal("fetch", fetchMock);

    renderPanel();

    await waitFor(() => expect(screen.getByRole("button", { name: "Start microphone" })).toBeEnabled());
    const micButton = screen.getByRole("button", { name: "Start microphone" });
    await user.click(micButton);

    expect(recognition.instance?.start).toHaveBeenCalledTimes(1);

    act(() => {
      recognition.instance?.onresult?.(makeSpeechResultEvent("spoken hello", false));
    });

    await user.click(screen.getByRole("button", { name: "Stop recording" }));
    expect(await screen.findByText("spoken hello")).toBeVisible();
    expect(await screen.findByText("voice answer")).toBeVisible();
  });

  it("connects the microphone analyser to the live visualizer and releases audio resources", async () => {
    const user = userEvent.setup();
    const recognition = installSpeechRecognitionMock();
    const stopTrack = vi.fn();
    const stream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
    const analyser = { fftSize: 0, frequencyBinCount: 256, smoothingTimeConstant: 0 } as AnalyserNode;
    const source = { connect: vi.fn() };
    const resume = vi.fn(async () => undefined);
    const close = vi.fn(async () => undefined);

    class MockAudioContext {
      state: AudioContextState = "suspended";
      createAnalyser = vi.fn(() => analyser);
      createMediaStreamSource = vi.fn(() => source);
      resume = resume;
      close = close;
    }

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => stream) },
    });
    vi.stubGlobal("AudioContext", MockAudioContext);

    renderPanel();
    await waitFor(() => expect(screen.getByRole("button", { name: "Start microphone" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Start microphone" }));

    const visualizer = await screen.findByTestId("audio-visualizer");
    await waitFor(() => expect(visualizer).toHaveAttribute("data-analyser-ready", "true"));
    expect(resume).toHaveBeenCalledOnce();
    expect(analyser.fftSize).toBe(512);
    expect(source.connect).toHaveBeenCalledWith(analyser);
    expect(recognition.instance?.start).toHaveBeenCalledOnce();

    await user.click(screen.getByRole("button", { name: "Stop recording" }));
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });

  it("scatters points from the message with the shared reward sound and haptic feedback", async () => {
    const user = userEvent.setup();

    vi.stubGlobal("fetch", makeFetchMock({ chatText: "great answer", score: 25 }));

    renderPanel();
    await sendMessage(user, "hello");

    expect(await screen.findByText("great answer")).toBeVisible();
    const pointsText = await screen.findByText("+25");
    const scoreBadge = pointsText.closest<HTMLElement>("[data-ai-practice-score-badge]");
    expect(scoreBadge).toHaveAttribute("role", "status");
    expect(scoreBadge?.querySelector('img[src="/score-icon.webp"]')).toBeInTheDocument();
    expect(playSoundEffect).not.toHaveBeenCalledWith("points");

    await waitFor(() => expect(rewardScatterPropsMock).toHaveBeenCalled());
    const scatterProps = rewardScatterPropsMock.mock.calls
      .map(([props]) => props as {
        points?: {
          amount?: number;
          source?: HTMLElement;
          target?: { current: HTMLElement | null };
          targetSelector?: string;
          zIndex?: number;
          iconSize?: number;
          flightStaggerMs?: number;
          arrivalSoundEffect?: string | false;
          vibrateOnArrival?: boolean;
        };
        onPointsStart?: () => void;
        onPointsArrive?: (amount: number, index: number) => void;
        onPointsComplete?: () => void;
      })
      .find((props) => props.points?.amount === 25);
    const messageBubble = document.querySelector<HTMLElement>("[data-ai-practice-message-bubble]");
    expect(scatterProps?.points?.source).toBe(messageBubble);
    expect(scatterProps?.points?.targetSelector).toBeUndefined();
    expect(scatterProps?.points?.zIndex).toBe(270);
    expect(scatterProps?.points).toMatchObject({
      iconSize: 32,
      flightStaggerMs: 780,
      arrivalSoundEffect: "points",
      vibrateOnArrival: true,
    });

    act(() => scatterProps?.onPointsStart?.());
    expect(playSoundEffect).toHaveBeenCalledWith("quiz-reward-box-pulse");
    expect(vibrate).toHaveBeenCalledWith("quiz-reward-pulse");
    expect(messageBubble).toHaveClass("animate-ai-practice-score-bubble-pulse");
    expect(document.querySelector("[data-reward-gem-hud-role='reward']")).toBeInTheDocument();
    const mainPointsDisplay = document.querySelector<HTMLElement>("[data-main-points-display]");
    expect(mainPointsDisplay).toHaveTextContent("100");
    expect(scatterProps?.points?.target?.current).toBe(mainPointsDisplay?.querySelector("span"));

    act(() => scatterProps?.onPointsArrive?.(5, 0));
    expect(mainPointsDisplay).toHaveTextContent("105");

    act(() => scatterProps?.onPointsComplete?.());
    expect(document.querySelector("[data-ai-practice-reward-displays]"))
      .toHaveClass("animate-ai-practice-reward-hud-exit");
  });

  it("awards points and launches the scatter while the assistant is still responding", async () => {
    const user = userEvent.setup();
    let resolveChatResponse: ((response: Response) => void) | null = null;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (String(input).includes("/api/ai-practice/score")) {
        return Promise.resolve(Response.json({ points: 25 }));
      }

      return new Promise<Response>((resolve) => {
        resolveChatResponse = resolve;
      });
    });

    vi.stubGlobal("fetch", fetchMock);
    renderPanel();

    await sendMessage(user, "A message before the reply.");
    const scoreBadge = await screen.findByText("+25");
    expect(scoreBadge).toBeVisible();
    expect(screen.queryByText("Assistant reply arrives later.")).not.toBeInTheDocument();

    const scatterProps = rewardScatterPropsMock.mock.calls
      .map(([props]) => props as { points?: { amount?: number; source?: HTMLElement }; onPointsStart?: () => void })
      .find((props) => props.points?.amount === 25);
    expect(scatterProps?.points?.source).toHaveAttribute("data-ai-practice-message-bubble");

    act(() => scatterProps?.onPointsStart?.());
    expect(document.querySelector("[data-ai-practice-reward-displays]")).toBeInTheDocument();
    expect(scatterProps?.points?.source).toHaveClass("animate-ai-practice-score-bubble-pulse");

    await act(async () => {
      resolveChatResponse?.(new Response("Assistant reply arrives later."));
    });
    expect(await screen.findByText("Assistant reply arrives later.")).toBeVisible();
  });

  it("keeps the composer docked at the bottom without fixed positioning when the viewport shrinks", () => {
    const keyboard = installMobileKeyboardEnvironment({ viewportHeight: 844 });

    const { container } = renderPanel();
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

function renderPanel() {
  return render(
    <LocaleProvider initialLocale="en">
      <AiPracticeChatPanel
        character={testCharacter}
        initialOpeningLine="Hello! How are you today?"
        language="en"
      />
    </LocaleProvider>,
  );
}

async function sendMessage(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.type(screen.getByPlaceholderText("Write your message..."), text);
  await user.click(screen.getByRole("button", { name: "Send message" }));
}

function makeFetchMock({
  chatText,
  translation = "translated text",
  score = 0,
}: {
  chatText: string;
  translation?: string;
  score?: number;
}) {
  return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);

    if (url.includes("/api/ai-practice/translate")) {
      return Promise.resolve(Response.json({ translation, targetLocale: "tr" }));
    }

    if (url.includes("/api/ai-practice/score")) {
      const body = init?.body ? JSON.parse(String(init.body)) as { awardPoints?: boolean } : null;
      return Promise.resolve(Response.json({ points: body?.awardPoints === false ? 0 : score }));
    }

    return Promise.resolve(new Response(chatText));
  });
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

function makeSpeechResultEvent(transcript: string, isFinal = true) {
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
