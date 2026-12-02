"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import {
  ChevronLeft,
  HelpCircle,
  Languages,
  Loader2,
  Mic,
  Pause,
  SendHorizonal,
  Volume2,
  X,
} from "lucide-react";
import { ScoreIcon } from "@/components/score-icon";
import { Button } from "@/components/ui/button";
import { SuperWaterText } from "@/components/super-water-text";
import { TypingIndicator } from "@/components/typing-indicator";
import { useAutoResizeTextarea } from "@/components/use-auto-resize-textarea";
import {
  getCharacterName,
  getCharacterVoiceProfile,
} from "@/features/ai-practice/ai-practice-data";
import { getAiPracticeChatBackground, getAiPracticeScenarioChatBackground } from "@/features/ai-practice/ai-practice-chat-backgrounds";
import {
  getScenarioProfession,
  getScenarioTitle,
  type AiPracticeScenario,
} from "@/features/ai-practice/ai-practice-scenarios";
import {
  parseAiPracticeScenarioHelpResponse,
  parseAiPracticeScenarioResponse,
  parseAiPracticeEvaluation,
  type ScenarioEvaluation,
} from "@/features/ai-practice/ai-practice-scenario-response";
import { getSpeechLanguage, speakText } from "@/features/cards/card-speech";
import { AudioVisualizer } from "@/features/ai-practice/components/audio-visualizer";
import { UpgradeDialog, type UpgradeDialogErrorCode } from "@/features/subscriptions/components/upgrade-dialog";
import { formatNumber, getLanguageDisplayName } from "@/i18n/labels";
import { useLocale, useT } from "@/i18n/locale-provider";
import { playSoundEffect } from "@/lib/sound-effects";
import { vibrate } from "@/lib/vibration";
import { RewardScatter } from "@/features/progress/components/reward-scatter";
import { MainPointsDisplay } from "@/features/progress/components/main-points-display";
import { RewardGemHud } from "@/features/progress/components/reward-gem-hud";
import { useProgressStats } from "@/features/progress/progress-client";
import { refreshLeaderboardPositions } from "@/features/leaderboard/leaderboard-refresh";
import { syncMissionsFromClientState } from "@/features/missions/mission-sync";
import { cn, createId } from "@/lib/utils";
import { sendTwaAnalyticsEvent } from "@/lib/twa-analytics";
import { useAppMessage } from "@/components/app-message-provider";
import type {
  AiPracticeCharacter,
  AiPracticeMessage,
  LanguageCode,
  LocaleCode,
  Tier,
} from "@/types/domain";

type TranslationStatus = "idle" | "loading" | "ready" | "error";

const CHAT_TIER_TEXT_CLASSES: Record<Tier, string> = {
  A1: "text-[var(--tier-a1-text)]",
  A2: "text-[var(--tier-a2-text)]",
  B1: "text-[var(--tier-b1-text)]",
  B2: "text-[var(--tier-b2-text)]",
  C1: "text-[var(--tier-c1-text)]",
};

interface ClientMessage extends AiPracticeMessage {
  id: string;
  score?: number;
  evaluation?: ScenarioEvaluation;
  helpSuggestions?: string[];
  translation?: {
    status: TranslationStatus;
    text?: string;
    requestedLocale?: LocaleCode;
    targetLocale?: LocaleCode;
  };
}

interface AiPracticePointsScatter {
  id: number;
  messageId: string;
  amount: number;
  source: HTMLElement;
  basePoints: number;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  abort?: () => void;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike | undefined;
  };
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  [index: number]: { transcript: string } | undefined;
}

export function AiPracticeChatPanel({
  character,
  initialOpeningLine,
  language,
  tier = "A1",
  scenario,
}: {
  character: AiPracticeCharacter;
  initialOpeningLine: string;
  language: LanguageCode;
  tier?: Tier;
  scenario?: AiPracticeScenario;
}) {
  const [messages, setMessages] = useState<ClientMessage[]>(() => [
    {
      id: createId("ai-opening"),
      role: "assistant",
      content: initialOpeningLine,
    },
  ]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [microphoneSupported, setMicrophoneSupported] = useState(false);
  const [audioAnalyser, setAudioAnalyser] = useState<AnalyserNode | null>(null);
  const [limitError, setLimitError] = useState<UpgradeDialogErrorCode | null>(null);
  const [evaluationFlashMessageId, setEvaluationFlashMessageId] = useState<string | null>(null);
  const [expandedEvaluationMessageId, setExpandedEvaluationMessageId] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpLoading, setHelpLoading] = useState(false);
  const [activePointsScatter, setActivePointsScatter] = useState<AiPracticePointsScatter | null>(null);
  const [rewardDisplaysVisible, setRewardDisplaysVisible] = useState(false);
  const [rewardDisplaysExiting, setRewardDisplaysExiting] = useState(false);
  const [rewardDisplayPoints, setRewardDisplayPoints] = useState(0);
  const [rewardScorePulse, setRewardScorePulse] = useState(0);
  const [scorePulseMessageId, setScorePulseMessageId] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const mainPointsTargetRef = useRef<HTMLSpanElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const microphoneStreamRef = useRef<MediaStream | null>(null);
  const audioVisualizerSessionRef = useRef(0);
  const finalTranscriptRef = useRef("");
  const latestTranscriptRef = useRef("");
  const shouldSendTranscriptRef = useRef(false);
  const evaluationFlashTimerRef = useRef<number | null>(null);
  const rewardDisplaysHideTimerRef = useRef<number | null>(null);
  const pendingScoreAwardsRef = useRef(new Map<string, { amount: number; basePoints: number }>());
  const pointsScatterQueueRef = useRef<AiPracticePointsScatter[]>([]);
  const activePointsScatterRef = useRef<AiPracticePointsScatter | null>(null);
  const pointsScatterIdRef = useRef(0);
  useAutoResizeTextarea(textareaRef, draft, !isRecording);
  const { locale } = useLocale();
  const t = useT();
  const { showMessage } = useAppMessage();
  const { stats, refreshStats } = useProgressStats();
  const latestKnownPointsRef = useRef(stats.totalPoints);
  if (stats.totalPoints > latestKnownPointsRef.current) {
    latestKnownPointsRef.current = stats.totalPoints;
  }
  const characterName = getCharacterName(character, language);
  const languageName = getLanguageDisplayName(language, locale);
  const chatBackground = getAiPracticeChatBackground(character.id);
  const scenarioChatBackground = scenario ? getAiPracticeScenarioChatBackground(scenario.id) : null;
  const characterImageSrc = scenario?.characterImageSrc ?? character.imageSrc;
  const scenarioTitle = scenario ? getScenarioTitle(scenario, locale) : null;
  const conversationPartnerName = scenario ? getScenarioProfession(scenario, locale) : characterName;

  const enqueuePointsScatter = useCallback((request: Omit<AiPracticePointsScatter, "id">) => {
    if (rewardDisplaysHideTimerRef.current !== null) {
      window.clearTimeout(rewardDisplaysHideTimerRef.current);
      rewardDisplaysHideTimerRef.current = null;
    }

    const queuedRequest = { ...request, id: ++pointsScatterIdRef.current };
    if (activePointsScatterRef.current) {
      pointsScatterQueueRef.current.push(queuedRequest);
      return;
    }

    activePointsScatterRef.current = queuedRequest;
    setActivePointsScatter(queuedRequest);
  }, []);

  const completePointsScatter = useCallback(() => {
    const nextRequest = pointsScatterQueueRef.current.shift() ?? null;
    activePointsScatterRef.current = nextRequest;
    setActivePointsScatter(nextRequest);

    if (nextRequest) return;

    setRewardDisplaysExiting(true);
    rewardDisplaysHideTimerRef.current = window.setTimeout(() => {
      rewardDisplaysHideTimerRef.current = null;
      setRewardDisplaysVisible(false);
      setRewardDisplaysExiting(false);
    }, 300);
  }, []);

  const handlePointsScatterStart = useCallback(() => {
    const activeRequest = activePointsScatterRef.current;
    if (!activeRequest) return;

    if (rewardDisplaysHideTimerRef.current !== null) {
      window.clearTimeout(rewardDisplaysHideTimerRef.current);
      rewardDisplaysHideTimerRef.current = null;
    }

    setRewardDisplayPoints(activeRequest.basePoints);
    setRewardDisplaysExiting(false);
    setRewardDisplaysVisible(true);
    setScorePulseMessageId(activeRequest.messageId);
    playSoundEffect("quiz-reward-box-pulse");
    vibrate("quiz-reward-pulse");
  }, []);

  const handlePointsScatterArrive = useCallback((awardedTotal: number) => {
    const activeRequest = activePointsScatterRef.current;
    if (!activeRequest) return;

    setRewardDisplayPoints(activeRequest.basePoints + awardedTotal);
    setRewardScorePulse((current) => current + 1);
  }, []);

  const scrollMessageListToBottom = useCallback(() => {
    const list = listRef.current;

    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }, []);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      setMicrophoneSupported(Boolean(getSpeechRecognitionConstructor()));
    });

    return () => {
      window.cancelAnimationFrame(frameId);
      audioVisualizerSessionRef.current += 1;
      recognitionRef.current?.abort?.();
      microphoneStreamRef.current?.getTracks().forEach((track) => track.stop());
      microphoneStreamRef.current = null;
      void audioContextRef.current?.close();
      audioContextRef.current = null;
    };
  }, []);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      scrollMessageListToBottom();
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [messages, scrollMessageListToBottom]);

  useEffect(() => {
    if (pendingScoreAwardsRef.current.size === 0) return;

    for (const [messageId, award] of pendingScoreAwardsRef.current) {
      const awardedMessage = messages.find((message) => message.id === messageId && message.score === award.amount);
      if (!awardedMessage) continue;

      const messageBubble = Array.from(
        document.querySelectorAll<HTMLElement>("[data-ai-practice-message-bubble]"),
      ).find((element) => element.dataset.aiPracticeMessageBubble === messageId);
      if (!messageBubble) continue;

      pendingScoreAwardsRef.current.delete(messageId);
      enqueuePointsScatter({ ...award, messageId, source: messageBubble });
    }
  }, [enqueuePointsScatter, messages]);

  useEffect(() => {
    function handleResize() {
      scrollMessageListToBottom();
    }

    const viewport = window.visualViewport;
    if (!viewport) return;
    viewport.addEventListener("resize", handleResize);
    return () => viewport.removeEventListener("resize", handleResize);
  }, [scrollMessageListToBottom]);

  useEffect(() => {
    return () => {
      if (evaluationFlashTimerRef.current !== null) {
        window.clearTimeout(evaluationFlashTimerRef.current);
      }
      if (rewardDisplaysHideTimerRef.current !== null) {
        window.clearTimeout(rewardDisplaysHideTimerRef.current);
      }
    };
  }, []);

  async function submitMessage(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    await submitContent(draft);
  }

  async function submitContent(rawContent: string) {
    const content = rawContent.trim();

    if (!content || pending) {
      return;
    }

    const userMessage: ClientMessage = {
      id: createId("ai-user"),
      role: "user",
      content,
    };
    const assistantMessage: ClientMessage = {
      id: createId("ai-assistant"),
      role: "assistant",
      content: "",
    };
    const requestMessages = messages
      .filter((message) => message.content.trim().length > 0)
      .map((message) => ({
        role: message.role,
        content: message.content,
      }));

    setMessages((current) => [...current, userMessage, assistantMessage]);
    setDraft("");
    setInterimTranscript("");
    setHelpOpen(false);
    setPending(true);
    const previousAssistantMessage = [...requestMessages]
      .reverse()
      .find((message) => message.role === "assistant")?.content ?? initialOpeningLine;
    void scoreUserMessage(userMessage, previousAssistantMessage, true, false);

    try {
      const response = await fetch("/api/ai-practice/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          language,
          characterId: character.id,
          mode: scenario ? "scenario" : "character",
          ...(scenario ? { scenarioId: scenario.id } : {}),
          uiLocale: locale,
          tier,
          messages: [...requestMessages, { role: userMessage.role, content: userMessage.content }],
        }),
      });

      if (!response.ok || !response.body) {
        const errorCode = await readErrorCode(response);

        if (errorCode === "ai_daily_limit" || errorCode === "ai_monthly_limit") {
          setLimitError(errorCode);
          setMessages((current) => current.filter((message) => message.id !== assistantMessage.id && message.id !== userMessage.id));
          setDraft(content);
          return;
        }

        if (errorCode === "scenario_subscription_required") {
          setLimitError(errorCode);
          setMessages((current) => current.filter((message) => message.id !== assistantMessage.id && message.id !== userMessage.id));
          setDraft(content);
          return;
        }

        removePendingMessages(userMessage.id, assistantMessage.id);
        showMessage(getLocalizedErrorMessage(errorCode, t), "error");
        return;
      }

      if (scenario) {
        const payload = parseAiPracticeScenarioResponse(JSON.stringify(await response.json().catch(() => null)));

        if (!payload) {
          removePendingMessages(userMessage.id, assistantMessage.id);
          showMessage(t("aiPractice.chat.error"), "error");
          return;
        }

        replaceAssistantMessage(assistantMessage.id, payload.reply);
        updateMessageEvaluation(userMessage.id, payload.evaluation);
        flashEvaluationLabel(userMessage.id);
        sendTwaAnalyticsEvent("fd_ai_practice_message", {
          params: {
            language,
            character_id: character.id,
            mode: "scenario",
            tier,
            scenario_id: scenario.id,
          },
        });
      } else {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let streamedText = "";

        while (true) {
          const { value, done } = await reader.read();

          if (done) {
            break;
          }

          streamedText += decoder.decode(value, { stream: true });
          replaceAssistantMessage(assistantMessage.id, streamedText);
        }

        streamedText += decoder.decode();

        if (streamedText.trim().length === 0) {
          removePendingMessages(userMessage.id, assistantMessage.id);
          showMessage(t("aiPractice.chat.emptyResponse"), "error");
        } else {
          sendTwaAnalyticsEvent("fd_ai_practice_message", {
            params: {
              language,
              character_id: character.id,
              mode: "character",
              tier,
            },
          });
          await scoreUserMessage(userMessage, streamedText, false, true);
        }
      }
    } catch {
      removePendingMessages(userMessage.id, assistantMessage.id);
      showMessage(t("aiPractice.chat.error"), "error");
    } finally {
      setPending(false);
      textareaRef.current?.focus();
    }
  }

  async function scoreUserMessage(
    userMessage: ClientMessage,
    assistantText: string,
    awardPoints: boolean,
    includeEvaluation: boolean,
  ) {
    try {
      const response = await fetch("/api/ai-practice/score", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          language,
          uiLocale: locale,
          characterId: character.id,
          userMessage: userMessage.content,
          assistantMessage: assistantText,
          awardPoints,
          includeEvaluation,
        }),
      });

      if (!response.ok) {
        return;
      }

      const payload = (await response.json()) as { points?: unknown; evaluation?: unknown };
      const points = Number(payload.points);
      const evaluation = includeEvaluation ? parseAiPracticeEvaluation(payload.evaluation) : null;

      if (evaluation) {
        updateMessageEvaluation(userMessage.id, evaluation);
        flashEvaluationLabel(userMessage.id);
      }

      if (points !== 25) {
        return;
      }

      const pointsBeforeAward = Math.max(stats.totalPoints, latestKnownPointsRef.current);
      latestKnownPointsRef.current = pointsBeforeAward + points;
      updateMessageScore(userMessage.id, points, pointsBeforeAward);
      refreshLeaderboardPositions();
      void refreshStats();
      void syncMissionsFromClientState();
    } catch {
      // Scoring is best-effort; never block the chat flow.
    }
  }

  function updateMessageScore(messageId: string, score: number, basePoints: number) {
    pendingScoreAwardsRef.current.set(messageId, { amount: score, basePoints });
    setMessages((current) => current.map((message) => (message.id === messageId ? { ...message, score } : message)));
  }

  function updateMessageEvaluation(messageId: string, evaluation: ScenarioEvaluation) {
    setMessages((current) =>
      current.map((message) => (message.id === messageId ? { ...message, evaluation } : message)),
    );
  }

  function flashEvaluationLabel(messageId: string) {
    setEvaluationFlashMessageId(messageId);

    if (evaluationFlashTimerRef.current !== null) {
      window.clearTimeout(evaluationFlashTimerRef.current);
    }

    evaluationFlashTimerRef.current = window.setTimeout(() => {
      setEvaluationFlashMessageId((current) => (current === messageId ? null : current));
      evaluationFlashTimerRef.current = null;
    }, 2_000);
  }

  function updateMessageHelpSuggestions(messageId: string, suggestions: string[]) {
    setMessages((current) =>
      current.map((message) => (message.id === messageId ? { ...message, helpSuggestions: suggestions } : message)),
    );
  }

  async function requestHelp() {
    if (pending) {
      return;
    }

    const latestUserMessage = getLatestUserMessage(messages);

    if (!latestUserMessage) {
      return;
    }

    setHelpOpen(true);
    if (latestUserMessage.helpSuggestions) {
      return;
    }

    setHelpLoading(true);

    try {
      const requestMessages = messages
        .filter((message) => message.content.trim().length > 0)
        .map((message) => ({ role: message.role, content: message.content }));
      const response = await fetch("/api/ai-practice/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          characterId: character.id,
          mode: scenario ? "scenario" : "character",
          ...(scenario ? { scenarioId: scenario.id } : {}),
          requestType: "help",
          uiLocale: locale,
          tier,
          messages: requestMessages,
        }),
      });

      if (!response.ok) {
        const errorCode = await readErrorCode(response);

        if (errorCode === "scenario_subscription_required") {
          setHelpOpen(false);
          setLimitError(errorCode);
          return;
        }

        showMessage(t("aiPractice.scenario.helpError"), "error");
        return;
      }

      const payload = parseAiPracticeScenarioHelpResponse(JSON.stringify(await response.json().catch(() => null)));

      if (!payload) {
        showMessage(t("aiPractice.scenario.helpError"), "error");
        return;
      }

      updateMessageHelpSuggestions(latestUserMessage.id, payload.suggestions);
    } catch {
      showMessage(t("aiPractice.scenario.helpError"), "error");
    } finally {
      setHelpLoading(false);
    }
  }

  function selectHelpSuggestion(suggestion: string) {
    setDraft(suggestion);
    setHelpOpen(false);
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  }

  async function translateMessage(message: ClientMessage) {
    if (!message.content.trim()) {
      return;
    }

    if (
      message.translation?.status === "loading" ||
      (message.translation?.status === "ready" && message.translation.requestedLocale === locale)
    ) {
      return;
    }

    updateMessageTranslation(message.id, { status: "loading", requestedLocale: locale });

    try {
      const response = await fetch("/api/ai-practice/translate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          language,
          targetLocale: locale,
          text: message.content,
        }),
      });

      if (!response.ok) {
        updateMessageTranslation(message.id, { status: "error", requestedLocale: locale });
        showMessage(t("aiPractice.chat.translationError"), "error");
        return;
      }

      const payload = (await response.json()) as { translation?: unknown; targetLocale?: unknown };
      const translation = typeof payload.translation === "string" ? payload.translation.trim() : "";
      const targetLocale = typeof payload.targetLocale === "string" ? (payload.targetLocale as LocaleCode) : locale;

      if (!translation) {
        updateMessageTranslation(message.id, { status: "error", requestedLocale: locale });
        showMessage(t("aiPractice.chat.translationError"), "error");
        return;
      }

      updateMessageTranslation(message.id, {
        status: "ready",
        text: translation,
        requestedLocale: locale,
        targetLocale,
      });
    } catch {
      updateMessageTranslation(message.id, { status: "error", requestedLocale: locale });
      showMessage(t("aiPractice.chat.translationError"), "error");
    }
  }

  function updateMessageTranslation(messageId: string, translation: ClientMessage["translation"]) {
    setMessages((current) => current.map((message) => (message.id === messageId ? { ...message, translation } : message)));
  }

  function replaceAssistantMessage(messageId: string, content: string) {
    setMessages((current) =>
      current.map((message) => (message.id === messageId ? { ...message, content } : message)),
    );
  }

  function removePendingMessages(userMessageId: string, assistantMessageId: string) {
    setMessages((current) =>
      current.filter((message) => message.id !== userMessageId && message.id !== assistantMessageId),
    );
  }

  function handleSpeakMessage(message: ClientMessage) {
    speakText(message.content, language, {
      voiceGender: getCharacterVoiceProfile(character).gender,
      voiceAge: getCharacterVoiceProfile(character).age,
    });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) {
      return;
    }

    event.preventDefault();
    void submitContent(draft);
  }

  async function toggleRecording() {
    if (isRecording) {
      shouldSendTranscriptRef.current = true;
      recognitionRef.current?.stop();
      stopAudioVisualizer();
      return;
    }

    const SpeechRecognition = getSpeechRecognitionConstructor();

    if (!SpeechRecognition || pending) {
      return;
    }

    const recognition = new SpeechRecognition();

    finalTranscriptRef.current = "";
    latestTranscriptRef.current = "";
    shouldSendTranscriptRef.current = true;
    setDraft("");
    setInterimTranscript("");

    recognition.lang = getSpeechLanguage(language);
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      let interim = "";
      let final = "";

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = getTranscriptFromSpeechResult(result);

        if (!transcript) {
          continue;
        }

        if (result?.isFinal) {
          final = `${final} ${transcript}`.trim();
        } else {
          interim = `${interim} ${transcript}`.trim();
        }
      }

      if (final) {
        finalTranscriptRef.current = `${finalTranscriptRef.current} ${final}`.trim();
      }

      latestTranscriptRef.current = `${finalTranscriptRef.current} ${interim}`.trim();
      setInterimTranscript(latestTranscriptRef.current);
    };
    recognition.onerror = () => {
      shouldSendTranscriptRef.current = false;
      setIsRecording(false);
      setInterimTranscript("");
      latestTranscriptRef.current = "";
      recognitionRef.current = null;
      stopAudioVisualizer();
    };
    recognition.onend = () => {
      const transcript = (latestTranscriptRef.current || finalTranscriptRef.current).trim();
      const shouldSend = shouldSendTranscriptRef.current;

      setIsRecording(false);
      setInterimTranscript("");
      latestTranscriptRef.current = "";
      recognitionRef.current = null;
      stopAudioVisualizer();

      if (shouldSend && transcript) {
        void submitContent(transcript);
      }
    };

    recognitionRef.current = recognition;
    setIsRecording(true);
    const audioSessionId = ++audioVisualizerSessionRef.current;

    try {
      await startAudioVisualizer(audioSessionId);
      if (audioSessionId !== audioVisualizerSessionRef.current) return;
      recognition.start();
    } catch {
      shouldSendTranscriptRef.current = false;
      setIsRecording(false);
      recognitionRef.current = null;
      stopAudioVisualizer();
    }
  }

  async function startAudioVisualizer(sessionId: number) {
    if (
      typeof navigator === "undefined"
      || !navigator.mediaDevices?.getUserMedia
      || typeof window.AudioContext !== "function"
    ) {
      return;
    }

    let stream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;

    try {
      audioContext = new window.AudioContext();
      audioContextRef.current = audioContext;
      const resumePromise = audioContext.state === "suspended"
        ? audioContext.resume().catch(() => undefined)
        : Promise.resolve();

      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (sessionId !== audioVisualizerSessionRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        if (audioContext.state !== "closed") void audioContext.close();
        return;
      }

      microphoneStreamRef.current = stream;
      await resumePromise;
      if (sessionId !== audioVisualizerSessionRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        if (audioContext.state !== "closed") void audioContext.close();
        return;
      }

      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.72;
      const source = audioContext.createMediaStreamSource(stream);
      source.connect(analyser);
      setAudioAnalyser(analyser);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (microphoneStreamRef.current === stream) microphoneStreamRef.current = null;
      if (audioContextRef.current === audioContext) audioContextRef.current = null;
      if (audioContext && audioContext.state !== "closed") void audioContext.close();
      if (sessionId === audioVisualizerSessionRef.current) setAudioAnalyser(null);
      // Ignore visualizer errors; speech recognition can still work.
    }
  }

  function stopAudioVisualizer() {
    audioVisualizerSessionRef.current += 1;
    microphoneStreamRef.current?.getTracks().forEach((track) => track.stop());
    microphoneStreamRef.current = null;
    void audioContextRef.current?.close();
    audioContextRef.current = null;
    setAudioAnalyser(null);
  }

  return (
    <section className="relative flex h-full max-h-full min-h-0 w-full flex-col overflow-hidden rounded-lg border border-border bg-background-card max-lg:rounded-none max-lg:border-x-0">
      {scenario && scenarioChatBackground ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-cover bg-center"
          data-ai-scenario-background={scenario.id}
          style={{ backgroundImage: `${scenarioChatBackground.overlay}, url(${scenarioChatBackground.imageSrc})` }}
        />
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `${chatBackground.overlay}, url(${chatBackground.imageSrc})` }}
        />
      )}
      <ChatHeader
        characterImageSrc={characterImageSrc}
        characterName={conversationPartnerName}
        scenarioTitle={scenarioTitle}
        tier={tier}
        language={language}
      />
      <MessageList
        refObject={listRef}
        messages={messages}
        characterImageSrc={characterImageSrc}
        characterName={conversationPartnerName}
        languageName={languageName}
        pending={pending}
        scorePulseMessageId={scorePulseMessageId}
        onScorePulseComplete={(messageId) => {
          setScorePulseMessageId((current) => (current === messageId ? null : current));
        }}
        evaluationFlashMessageId={evaluationFlashMessageId}
        expandedEvaluationMessageId={expandedEvaluationMessageId}
        onTranslate={translateMessage}
        onSpeak={handleSpeakMessage}
        onToggleEvaluation={(messageId) => {
          setExpandedEvaluationMessageId((current) => (current === messageId ? null : messageId));
        }}
      />
      <div className="relative z-10 shrink-0 bg-black">
        <ChatHelpMenu
          latestUserMessage={getLatestUserMessage(messages)}
          open={helpOpen}
          loading={helpLoading}
          pending={pending}
          onToggle={() => {
            if (helpOpen) {
              setHelpOpen(false);
            } else {
              void requestHelp();
            }
          }}
          onSelectSuggestion={selectHelpSuggestion}
        />
        <ChatComposer
          draft={isRecording && interimTranscript ? interimTranscript : draft}
          pending={pending}
          isRecording={isRecording}
          microphoneSupported={microphoneSupported}
          textareaRef={textareaRef}
          analyser={audioAnalyser}
          onChange={setDraft}
          onKeyDown={handleKeyDown}
          onSubmit={submitMessage}
          onToggleRecording={toggleRecording}
          onTextareaFocus={() => {
            scrollMessageListToBottom();
          }}
        />
      </div>

      {activePointsScatter ? (
        <RewardScatter
          key={activePointsScatter.id}
          points={{
            amount: activePointsScatter.amount,
            source: activePointsScatter.source,
            target: mainPointsTargetRef,
            iconSize: 32,
            flightStaggerMs: 780,
            zIndex: 270,
            arrivalSoundEffect: "points",
            vibrateOnArrival: true,
          }}
          onPointsStart={handlePointsScatterStart}
          onPointsArrive={handlePointsScatterArrive}
          onPointsComplete={completePointsScatter}
        />
      ) : null}

      {rewardDisplaysVisible && typeof document !== "undefined" ? createPortal(
        <div
          className={rewardDisplaysExiting ? "animate-ai-practice-reward-hud-exit" : "animate-streak-reward-hud-enter"}
          data-ai-practice-reward-displays
          style={{
            position: "fixed",
            insetInline: 0,
            top: "1rem",
            zIndex: 260,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "0.25rem",
            pointerEvents: "none",
          }}
        >
          <MainPointsDisplay
            targetRef={mainPointsTargetRef}
            pulse={rewardScorePulse}
            data-ai-practice-main-points
            value={formatNumber(locale, rewardDisplayPoints)}
          />
          <RewardGemHud animate hudRole="reward" />
        </div>,
        document.body,
      ) : null}

      <UpgradeDialog
        open={limitError !== null}
        errorCode={limitError}
        onOpenChange={(open) => {
          if (!open) {
            setLimitError(null);
          }
        }}
      />
    </section>
  );
}

function ChatHeader({
  characterImageSrc,
  characterName,
  scenarioTitle,
  tier,
  language,
}: {
  characterImageSrc: string;
  characterName: string;
  scenarioTitle: string | null;
  tier: Tier;
  language: LanguageCode;
}) {
  const t = useT();

  return (
    <header className="relative z-10 flex shrink-0 items-center gap-2 border-b border-white/15 bg-black px-3 py-2 sm:px-4">
      <Link
        href={`/ai-practice/${language}`}
        prefetch
        onClick={() => vibrate("tap")}
        aria-label={t("common.back")}
        className="-ml-1 inline-flex size-10 shrink-0 items-center justify-center rounded-md text-white transition-colors hover:bg-white/10"
      >
        <ChevronLeft className="size-6" aria-hidden="true" />
        <span className="sr-only">{t("common.back")}</span>
      </Link>
      <div className="relative size-9 shrink-0 overflow-hidden rounded-full bg-background-muted">
        <Image
          src={characterImageSrc}
          alt={characterName}
          fill
          sizes="36px"
          className="origin-top scale-[2] object-cover object-top"
          priority
        />
      </div>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-base font-semibold text-white">{scenarioTitle ?? characterName}</h1>
        {scenarioTitle ? <p className="truncate text-[11px] text-white/65">{characterName}</p> : null}
      </div>
      <span className={cn("shrink-0 text-xs font-bold", CHAT_TIER_TEXT_CLASSES[tier])}>
        {tier}
      </span>
    </header>
  );
}

function MessageList({
  refObject,
  messages,
  characterImageSrc,
  characterName,
  languageName,
  pending,
  scorePulseMessageId,
  onScorePulseComplete,
  evaluationFlashMessageId,
  expandedEvaluationMessageId,
  onTranslate,
  onSpeak,
  onToggleEvaluation,
}: {
  refObject: RefObject<HTMLDivElement | null>;
  messages: ClientMessage[];
  characterImageSrc: string;
  characterName: string;
  languageName: string;
  pending: boolean;
  scorePulseMessageId: string | null;
  onScorePulseComplete: (messageId: string) => void;
  evaluationFlashMessageId: string | null;
  expandedEvaluationMessageId: string | null;
  onTranslate: (message: ClientMessage) => void;
  onSpeak: (message: ClientMessage) => void;
  onToggleEvaluation: (messageId: string) => void;
}) {
  const t = useT();

  return (
    <div
      ref={refObject}
      className="relative z-10 min-h-0 flex-1 touch-pan-y overscroll-contain overflow-y-auto p-3 sm:p-5"
      data-ai-chat-scroll="true"
    >
      {messages.length === 0 ? (
        <div className="mx-auto flex min-h-full max-w-lg flex-col items-center justify-center text-center">
          <div className="relative size-24 overflow-hidden rounded-full bg-background-muted">
            <Image
              src={characterImageSrc}
              alt=""
              fill
              sizes="96px"
              className="origin-top scale-[2] object-cover object-top"
            />
          </div>
          <h2 className="mt-5 text-xl font-semibold text-foreground">
            {t("aiPractice.chat.emptyTitle", { name: characterName })}
          </h2>
          <p className="mt-2 text-sm leading-6 text-foreground-secondary">
            {t("aiPractice.chat.emptyDescription", { language: languageName })}
          </p>
        </div>
      ) : (
        <div className="space-y-5 pb-2">
          {messages.map((message) => (
            <ChatMessage
              key={message.id}
              message={message}
              pending={pending && message.role === "assistant" && !message.content}
              scorePulseActive={scorePulseMessageId === message.id}
              onScorePulseComplete={() => onScorePulseComplete(message.id)}
              evaluationFlashVisible={evaluationFlashMessageId === message.id}
              evaluationExpanded={expandedEvaluationMessageId === message.id}
              onTranslate={() => onTranslate(message)}
              onSpeak={() => onSpeak(message)}
              onToggleEvaluation={() => onToggleEvaluation(message.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ChatMessage({
  message,
  pending,
  scorePulseActive,
  onScorePulseComplete,
  evaluationFlashVisible,
  evaluationExpanded,
  onTranslate,
  onSpeak,
  onToggleEvaluation,
}: {
  message: ClientMessage;
  pending: boolean;
  scorePulseActive: boolean;
  onScorePulseComplete: () => void;
  evaluationFlashVisible: boolean;
  evaluationExpanded: boolean;
  onTranslate: () => void;
  onSpeak: () => void;
  onToggleEvaluation: () => void;
}) {
  const isUser = message.role === "user";
  const t = useT();

  return (
    <article className={cn("flex animate-message-pop", isUser ? "justify-end" : "justify-start")}>
      <div className="min-w-0 flex-1">
        <div className={cn("flex max-w-[86%] flex-col", isUser ? "ml-auto items-end" : "items-start")}>
          <div
            className={cn(
              "min-h-20 rounded-2xl px-5 py-4 text-sm leading-6",
              scorePulseActive ? "animate-ai-practice-score-bubble-pulse" : null,
              isUser
                ? "bg-background-inverse text-foreground-inverse"
                : "relative bg-white text-slate-950 shadow-sm whitespace-pre-wrap before:absolute before:-left-1.5 before:top-4 before:size-3 before:rotate-45 before:bg-white",
            )}
            data-ai-practice-message-bubble={isUser ? message.id : undefined}
            onAnimationEnd={scorePulseActive ? onScorePulseComplete : undefined}
          >
            {pending ? <TypingIndicator label={t("common.loading")} /> : message.content}
          </div>
          {isUser && message.score ? <ScoreBadge messageId={message.id} score={message.score} /> : null}
          {!pending && message.content ? (
            <>
              {isUser && message.evaluation ? (
                <ScenarioEvaluationIndicator
                  evaluation={message.evaluation}
                  flashVisible={evaluationFlashVisible}
                  expanded={evaluationExpanded}
                  onToggle={onToggleEvaluation}
                />
              ) : null}
              <MessageActions message={message} onTranslate={onTranslate} onSpeak={onSpeak} />
              <TranslationView translation={message.translation} />
            </>
          ) : null}
        </div>
      </div>
    </article>
  );
}

const SCENARIO_EVALUATION_PANEL_CLASSES: Record<ScenarioEvaluation["tier"], string> = {
  green: "border-emerald-400/40 bg-emerald-500/10",
  yellow: "border-amber-400/40 bg-amber-400/10",
  red: "border-rose-400/40 bg-rose-500/10",
};

function ScenarioEvaluationIndicator({
  evaluation,
  flashVisible,
  expanded,
  onToggle,
}: {
  evaluation: ScenarioEvaluation;
  flashVisible: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const t = useT();
  const labelKey = {
    green: "aiPractice.scenario.evaluation.green",
    yellow: "aiPractice.scenario.evaluation.yellow",
    red: "aiPractice.scenario.evaluation.red",
  } as const;

  return (
    <div className="mt-2 flex flex-col items-end gap-1.5 text-white" data-scenario-evaluation={evaluation.tier}>
      <div className="flex items-center gap-1.5">
        <span
          className={cn(
            "overflow-hidden whitespace-nowrap text-[11px] font-semibold transition-[max-width,opacity,transform] duration-300",
            flashVisible ? "max-w-40 translate-x-0 opacity-100" : "pointer-events-none max-w-0 translate-x-1 opacity-0",
            "text-white",
          )}
        >
          {t(labelKey[evaluation.tier])}
        </span>
        <button
          type="button"
          onClick={onToggle}
          aria-label={t("aiPractice.scenario.evaluation.showDetails")}
          aria-expanded={expanded}
          className="inline-flex size-6 items-center justify-center rounded-full transition-transform duration-300 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <span className="size-3 rounded-full bg-white ring-2 ring-white/60" />
        </button>
      </div>
      <div
        className={cn(
          "grid w-full max-w-[19rem] transition-[grid-template-rows,opacity,margin] duration-300",
          expanded ? "mt-0 grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className={cn("rounded-xl border px-3 py-2 text-left text-xs leading-5 text-white", SCENARIO_EVALUATION_PANEL_CLASSES[evaluation.tier])}>
            <p>{evaluation.explanation}</p>
            <p className="mt-1.5 font-semibold">
              {t("aiPractice.scenario.evaluation.suggestedReply")}: <span className="font-normal">{evaluation.suggestedReply}</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function MessageActions({
  message,
  onTranslate,
  onSpeak,
}: {
  message: ClientMessage;
  onTranslate: () => void;
  onSpeak: () => void;
}) {
  const t = useT();
  const isTranslating = message.translation?.status === "loading";

  return (
    <div className="mt-1.5 flex items-center gap-1.5 text-white">
      <button
        type="button"
        onClick={onTranslate}
        disabled={isTranslating}
        aria-label={t("aiPractice.chat.translate")}
        title={t("aiPractice.chat.translate")}
        className="inline-flex size-8 items-center justify-center rounded-md transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        {isTranslating ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Languages className="size-4" aria-hidden="true" />}
      </button>
      <button
        type="button"
        onClick={onSpeak}
        aria-label={t("aiPractice.chat.speakMessage")}
        title={t("aiPractice.chat.speakMessage")}
        className="inline-flex size-8 items-center justify-center rounded-md transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <Volume2 className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function ScoreBadge({ messageId, score }: { messageId: string; score: number }) {
  const t = useT();
  const label = `+${score} ${t("common.points")}`;

  return (
    <div
      role="status"
      aria-label={label}
      data-ai-practice-score-badge={messageId}
      className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-sm font-bold text-white"
    >
      <ScoreIcon size={18} />
      <span>+{score}</span>
    </div>
  );
}

function TranslationView({ translation }: { translation?: ClientMessage["translation"] }) {
  const t = useT();

  if (!translation || translation.status === "idle") {
    return null;
  }

  if (translation.status === "loading") {
    return <p className="mt-1.5 text-xs text-white"><SuperWaterText>{t("aiPractice.chat.translating")}</SuperWaterText></p>;
  }

  if (translation.status === "error") {
    return null;
  }

  return (
    <p className="mt-2 rounded-md border border-white/15 bg-white/10 px-3 py-2 text-xs leading-5 text-white">
      {translation.text}
    </p>
  );
}

function ChatHelpMenu({
  latestUserMessage,
  open,
  loading,
  pending,
  onToggle,
  onSelectSuggestion,
}: {
  latestUserMessage: ClientMessage | null;
  open: boolean;
  loading: boolean;
  pending: boolean;
  onToggle: () => void;
  onSelectSuggestion: (suggestion: string) => void;
}) {
  const t = useT();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const suggestions = latestUserMessage?.helpSuggestions ?? [];

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        onToggle();
      }
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        onToggle();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onToggle, open]);

  return (
    <div ref={menuRef} className="pointer-events-none absolute bottom-[calc(100%+0.5rem)] right-3 z-30 flex max-w-[calc(100%-1.5rem)] flex-col items-end gap-2">
      {open ? (
        <div
          className="pointer-events-auto w-[min(21rem,calc(100vw-1.5rem))] rounded-2xl border border-border bg-background-card/95 p-2.5 shadow-md backdrop-blur-md"
          data-ai-practice-help="menu"
          role="menu"
        >
          <div className="flex items-center justify-between gap-2 px-1 pb-2">
            <p className="text-xs font-semibold text-foreground">{t("aiPractice.scenario.helpTitle")}</p>
            <button
              type="button"
              onClick={onToggle}
              aria-label={t("aiPractice.scenario.closeHelp")}
              className="inline-flex size-7 items-center justify-center rounded-full text-foreground-muted transition-colors hover:bg-background-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          {loading ? (
            <div className="flex items-center gap-2 rounded-xl bg-background-muted px-3 py-2 text-xs text-foreground-muted">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <SuperWaterText>{t("aiPractice.scenario.helpLoading")}</SuperWaterText>
            </div>
          ) : suggestions.length > 0 ? (
            <div className="grid gap-1.5">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  role="menuitem"
                  onClick={() => onSelectSuggestion(suggestion)}
                  className="rounded-xl bg-background-muted px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-brand/10 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-background-muted px-3 py-2 text-xs text-foreground-muted">{t("aiPractice.scenario.helpEmpty")}</p>
          )}
        </div>
      ) : null}
      <button
        type="button"
        onClick={onToggle}
        disabled={!latestUserMessage || pending}
        aria-label={t("aiPractice.scenario.help")}
        aria-expanded={open}
        className="pointer-events-auto relative -top-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-background-card px-3 py-2 text-xs font-semibold text-foreground shadow-sm transition-[transform,background-color] duration-200 hover:-translate-y-0.5 hover:bg-background-muted disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        data-ai-practice-help="button"
      >
        {open ? <X className="size-3.5" aria-hidden="true" /> : <HelpCircle className="size-3.5" aria-hidden="true" />}
        <span>{open ? t("aiPractice.scenario.closeHelp") : t("aiPractice.scenario.help")}</span>
      </button>
    </div>
  );
}

function ChatComposer({
  draft,
  pending,
  isRecording,
  microphoneSupported,
  textareaRef,
  analyser,
  onChange,
  onKeyDown,
  onSubmit,
  onToggleRecording,
  onTextareaFocus,
}: {
  draft: string;
  pending: boolean;
  isRecording: boolean;
  microphoneSupported: boolean;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  analyser: AnalyserNode | null;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onToggleRecording: () => void;
  onTextareaFocus?: () => void;
}) {
  const t = useT();
  const micLabel = microphoneSupported
    ? isRecording
      ? t("aiPractice.chat.stopMic")
      : t("aiPractice.chat.startMic")
    : t("aiPractice.chat.micUnsupported");

  return (
    <form
      onSubmit={onSubmit}
      className="-translate-y-[14px] border-t border-white/10 bg-black p-2 sm:p-3"
      data-chat-composer="bottom"
    >
      <div className="mx-auto w-full">
        <div
          className={cn(
            "flex gap-1.5 rounded-[25px] border border-neutral-700 bg-neutral-900 p-1.5 focus-within:border-neutral-500",
            isRecording ? "items-center" : "items-end",
          )}
          data-chat-composer-input="true"
        >
          {isRecording ? (
            <div className="flex min-h-9 flex-1 items-center px-2">
              <AudioVisualizer analyser={analyser} />
            </div>
          ) : (
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={onKeyDown}
              onFocus={onTextareaFocus}
              rows={1}
              maxLength={900}
              placeholder={t("aiPractice.chat.placeholder")}
              className="max-h-[7.5rem] min-h-9 flex-1 resize-none overflow-hidden bg-transparent px-3 py-2 text-sm leading-5 text-neutral-100 outline-none placeholder:text-neutral-400"
              disabled={pending}
            />
          )}
          <button
            type="button"
            onClick={onToggleRecording}
            disabled={pending || !microphoneSupported}
            aria-label={micLabel}
            title={micLabel}
            className={cn(
              "inline-flex size-9 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
              isRecording ? "text-rose-400 animate-pulse" : "text-neutral-400 hover:bg-white/10 hover:text-white",
            )}
          >
            {isRecording ? <Pause className="size-5" aria-hidden="true" /> : <Mic className="size-5" aria-hidden="true" />}
          </button>
          {!isRecording ? (
            <Button
              type="submit"
              size="icon"
              disabled={pending || draft.trim().length === 0}
              aria-label={t("aiPractice.chat.send")}
              className="size-9 rounded-full bg-brand text-brand-foreground hover:bg-brand-hover disabled:opacity-50"
            >
              {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <SendHorizonal className="size-4" aria-hidden="true" />}
            </Button>
          ) : null}
        </div>
      </div>
    </form>
  );
}

async function readErrorCode(response: Response) {
  try {
    const payload = (await response.json()) as { errorCode?: unknown };
    return typeof payload.errorCode === "string" ? payload.errorCode : null;
  } catch {
    return null;
  }
}

function getLatestUserMessage(messages: ClientMessage[]) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];

    if (message?.role === "user" && message.content.trim()) {
      return message;
    }
  }

  return null;
}

function getLocalizedErrorMessage(errorCode: string | null, t: ReturnType<typeof useT>) {
  if (errorCode === "auth_required") {
    return t("aiPractice.chat.loginRequired");
  }

  if (errorCode === "not_configured") {
    return t("aiPractice.chat.notConfigured");
  }

  if (errorCode === "invalid_request" || errorCode === "unknown_character" || errorCode === "unknown_scenario") {
    return t("aiPractice.chat.invalidRequest");
  }

  if (errorCode === "ai_daily_limit" || errorCode === "ai_monthly_limit") {
    return t("aiPractice.chat.limitReached");
  }

  return t("aiPractice.chat.error");
}

function getSpeechRecognitionConstructor() {
  if (typeof window === "undefined") {
    return null;
  }

  const speechWindow = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };

  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
}

function getTranscriptFromSpeechResult(result: SpeechRecognitionResultLike | undefined) {
  const firstAlternative = result?.[0];

  if (!firstAlternative) {
    return "";
  }

  return firstAlternative.transcript.trim();
}
