import { describe, expect, it } from "vitest";
import {
  isAiPracticeChatPath,
  isAskChatPath,
  isMessagingChatPath,
} from "@/lib/chat-routes";

describe("messaging chat routes", () => {
  it("matches AI Practice conversations but not the selection screens", () => {
    expect(isAiPracticeChatPath("/ai-practice/en/clara")).toBe(true);
    expect(isAiPracticeChatPath("/ai-practice/en/clara/")).toBe(true);
    expect(isAiPracticeChatPath("/ai-practice/en/character")).toBe(false);
    expect(isAiPracticeChatPath("/ai-practice/en")).toBe(false);
  });

  it("matches Ask conversations only when a language segment is present", () => {
    expect(isAskChatPath("/ask/en")).toBe(true);
    expect(isAskChatPath("/ask/en/")).toBe(true);
    expect(isAskChatPath("/ask")).toBe(false);
  });

  it("combines the two messaging destinations", () => {
    expect(isMessagingChatPath("/ai-practice/en/clara")).toBe(true);
    expect(isMessagingChatPath("/ask/en")).toBe(true);
    expect(isMessagingChatPath("/ai-practice/en/character")).toBe(false);
    expect(isMessagingChatPath("/ask")).toBe(false);
  });
});
