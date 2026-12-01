import { buildEvaluationPrompt, scoreAiPracticeMessage } from "@/features/ai-practice/ai-practice-scoring";
import { vi } from "vitest";

const mockCreate = vi.hoisted(() => vi.fn());

vi.mock("openai", () => ({
  default: class MockOpenAI {
    responses = { create: mockCreate };
  },
}));

const mockInsert = vi.hoisted(() => vi.fn());
const mockRpc = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({
      insert: mockInsert,
    }),
    rpc: mockRpc,
  }),
}));

const input = {
  userId: "user-1",
  language: "en" as const,
  characterId: "clara",
  userMessage: "Hello!",
  assistantMessage: "Hi there!",
};

function makeEvaluationResponse() {
  return {
    output: [
      {
        type: "message" as const,
        content: [{
          type: "output_text" as const,
          text: JSON.stringify({
            evaluation: {
              tier: "green",
              explanation: "Yanıtın doğal ve anlaşılır.",
              suggestedReply: "That sounds nice. What did you like most?",
            },
          }),
        }],
      },
    ],
  };
}

describe("scoreAiPracticeMessage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    process.env.OPENAI_API_KEY = "test-key";
    mockInsert.mockResolvedValue({ error: null });
    mockRpc.mockResolvedValue({ error: null });
  });

  it("awards 25 points for every message without asking a model to judge its quality", async () => {
    const result = await scoreAiPracticeMessage({ ...input, userMessage: "ok" });

    expect(result).toEqual({ points: 25 });
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockInsert).toHaveBeenCalledWith({
      user_id: input.userId,
      points: 25,
      message_text: "ok",
      assistant_text: input.assistantMessage,
      character_id: input.characterId,
      language: input.language,
    });
    expect(mockRpc).toHaveBeenCalledWith("increment_ai_practice_points", {
      p_user_id: input.userId,
      p_points: 25,
    });
  });

  it("still awards 25 points when the OpenAI key is missing", async () => {
    delete process.env.OPENAI_API_KEY;

    const result = await scoreAiPracticeMessage(input);

    expect(result).toEqual({ points: 25 });
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockRpc).toHaveBeenCalledWith("increment_ai_practice_points", {
      p_user_id: input.userId,
      p_points: 25,
    });
  });

  it("keeps optional language feedback separate from the fixed point award", async () => {
    mockCreate.mockResolvedValue(makeEvaluationResponse());

    const result = await scoreAiPracticeMessage({
      ...input,
      uiLocale: "tr",
      includeEvaluation: true,
    });

    expect(result).toEqual({
      points: 25,
      evaluation: {
        tier: "green",
        explanation: "Yanıtın doğal ve anlaşılır.",
        suggestedReply: "That sounds nice. What did you like most?",
      },
    });
    expect(mockRpc).toHaveBeenCalledWith("increment_ai_practice_points", {
      p_user_id: input.userId,
      p_points: 25,
    });
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ max_output_tokens: 320 }));
  });

  it("can generate message feedback without awarding points a second time", async () => {
    mockCreate.mockResolvedValue(makeEvaluationResponse());

    const result = await scoreAiPracticeMessage({
      ...input,
      awardPoints: false,
      includeEvaluation: true,
    });

    expect(result).toMatchObject({ points: 0, evaluation: { tier: "green" } });
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("asks for separate feedback in the UI language without requesting a score", () => {
    const prompt = buildEvaluationPrompt({
      ...input,
      uiLocale: "tr",
      includeEvaluation: true,
    });

    expect(prompt).toContain("feedback explanation must be in Türkçe (tr)");
    expect(prompt).toContain("separate UI feedback");
    expect(prompt).not.toContain("Score the learner");
  });

  it("still awards 25 points when optional feedback generation fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mockCreate.mockRejectedValue(new Error("OpenAI error"));

    const result = await scoreAiPracticeMessage({ ...input, includeEvaluation: true });

    expect(result).toEqual({ points: 25 });
    expect(mockRpc).toHaveBeenCalledWith("increment_ai_practice_points", {
      p_user_id: input.userId,
      p_points: 25,
    });
    consoleError.mockRestore();
  });

  it("does not report points if persistence fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mockInsert.mockResolvedValue({ error: new Error("Database error") });

    const result = await scoreAiPracticeMessage(input);

    expect(result).toEqual({ points: 0 });
    expect(mockRpc).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
