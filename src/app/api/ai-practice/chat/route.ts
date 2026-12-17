import OpenAI from "openai";
import type { ResponseStreamEvent } from "openai/resources/responses/responses";
import { getAiPracticeCharacter } from "@/features/ai-practice/ai-practice-data";
import { getAiPracticeScenario } from "@/features/ai-practice/ai-practice-scenarios";
import {
  AI_PRACTICE_DEFAULT_MODEL,
  createAiPracticeSafetyIdentifier,
  extractResponseOutputText,
} from "@/features/ai-practice/ai-practice-openai";
import {
  buildAiPracticeInput,
  buildAiPracticeInstructions,
  buildAiPracticeScenarioEvaluationInstructions,
  buildAiPracticeHelpInstructions,
} from "@/features/ai-practice/ai-practice-prompts";
import {
  AI_PRACTICE_SCENARIO_HELP_RESPONSE_FORMAT,
  AI_PRACTICE_SCENARIO_RESPONSE_FORMAT,
  parseAiPracticeScenarioHelpResponse,
  parseAiPracticeScenarioResponse,
} from "@/features/ai-practice/ai-practice-scenario-response";
import { aiPracticeChatRequestSchema } from "@/features/ai-practice/ai-practice-schema";
import { getCurrentAuthUser } from "@/features/auth/auth-session";
import { assertAndRecordAiUsage } from "@/features/subscriptions/ai-usage-service";
import { getUserEntitlementsOrNull } from "@/features/subscriptions/subscription-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_OUTPUT_TOKENS = 420;

export async function POST(request: Request) {
  const user = await getCurrentAuthUser();

  if (!user) {
    return Response.json({ errorCode: "auth_required" }, { status: 401 });
  }

  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return Response.json({ errorCode: "not_configured" }, { status: 503 });
  }

  const parsed = aiPracticeChatRequestSchema.safeParse(await request.json().catch(() => null));

  if (!parsed.success) {
    return Response.json({ errorCode: "invalid_request" }, { status: 400 });
  }

  const scenario = parsed.data.mode === "scenario" && parsed.data.scenarioId
    ? getAiPracticeScenario(parsed.data.scenarioId)
    : null;
  const character = getAiPracticeCharacter(scenario?.characterId ?? parsed.data.characterId);

  if (!character) {
    return Response.json({ errorCode: scenario ? "unknown_scenario" : "unknown_character" }, { status: 404 });
  }

  if (parsed.data.mode === "scenario" && !scenario) {
    return Response.json({ errorCode: "unknown_scenario" }, { status: 404 });
  }

  const entitlements = await getUserEntitlementsOrNull(user.id);
  if (!entitlements) {
    return Response.json({ errorCode: "usage_unavailable" }, { status: 503 });
  }

  if (scenario && entitlements.effectivePlan === "free") {
    return Response.json({ errorCode: "scenario_subscription_required" }, { status: 403 });
  }

  let aiLimitError: Awaited<ReturnType<typeof assertAndRecordAiUsage>>;
  try {
    aiLimitError = await assertAndRecordAiUsage(user.id, entitlements.effectivePlan, "chat");
  } catch {
    return Response.json({ errorCode: "usage_unavailable" }, { status: 503 });
  }

  if (aiLimitError) {
    return Response.json({ errorCode: aiLimitError }, { status: 429 });
  }

  const openai = new OpenAI({ apiKey });
  const model = process.env.OPENAI_AI_PRACTICE_MODEL?.trim() || AI_PRACTICE_DEFAULT_MODEL;
  const input = buildAiPracticeInput({
    character,
    language: parsed.data.language,
    messages: parsed.data.messages,
  });

  if (parsed.data.requestType === "help") {
    const instructions = buildAiPracticeHelpInstructions({
      character,
      language: parsed.data.language,
      tier: parsed.data.tier,
      scenario: scenario ?? undefined,
      uiLocale: parsed.data.uiLocale,
    });

    try {
      const response = await openai.responses.create({
        model,
        instructions,
        input,
        max_output_tokens: 180,
        reasoning: { effort: "minimal" },
        store: false,
        text: { format: AI_PRACTICE_SCENARIO_HELP_RESPONSE_FORMAT, verbosity: "low" },
        truncation: "auto",
        safety_identifier: createAiPracticeSafetyIdentifier(user.id),
      });
      const rawOutput = response.output_text || extractResponseOutputText(response);
      const payload = parseAiPracticeScenarioHelpResponse(rawOutput);

      if (!payload) {
        return Response.json({ errorCode: "upstream_error" }, { status: 502 });
      }

      return Response.json(payload, {
        headers: {
          "Cache-Control": "no-store",
        },
      });
    } catch {
      return Response.json({ errorCode: "upstream_error" }, { status: 502 });
    }
  }

  if (scenario) {
    const instructions = buildAiPracticeScenarioEvaluationInstructions({
      character,
      language: parsed.data.language,
      tier: parsed.data.tier,
      scenario,
      uiLocale: parsed.data.uiLocale,
    });

    try {
      const response = await openai.responses.create({
        model,
        instructions,
        input,
        max_output_tokens: MAX_OUTPUT_TOKENS,
        reasoning: { effort: "minimal" },
        store: false,
        text: {
          format: AI_PRACTICE_SCENARIO_RESPONSE_FORMAT,
          verbosity: "low",
        },
        truncation: "auto",
        safety_identifier: createAiPracticeSafetyIdentifier(user.id),
      });
      const rawOutput = response.output_text || extractResponseOutputText(response);
      const payload = parseAiPracticeScenarioResponse(rawOutput);

      if (!payload) {
        return Response.json({ errorCode: "upstream_error" }, { status: 502 });
      }

      return Response.json(payload, {
        headers: {
          "Cache-Control": "no-store",
        },
      });
    } catch {
      return Response.json({ errorCode: "upstream_error" }, { status: 502 });
    }
  }

  const instructions = buildAiPracticeInstructions({
    character,
    language: parsed.data.language,
    tier: parsed.data.tier,
  });

  let responseStream: AsyncIterable<ResponseStreamEvent>;

  try {
    responseStream = (await openai.responses.create({
      model,
      instructions,
      input,
      max_output_tokens: MAX_OUTPUT_TOKENS,
      reasoning: { effort: "minimal" },
      stream: true,
      store: false,
      text: { format: { type: "text" }, verbosity: "low" },
      truncation: "auto",
      safety_identifier: createAiPracticeSafetyIdentifier(user.id),
    })) as AsyncIterable<ResponseStreamEvent>;
  } catch {
    return Response.json({ errorCode: "upstream_error" }, { status: 502 });
  }

  const encoder = new TextEncoder();

  return new Response(
    new ReadableStream({
      async start(controller) {
        let emittedText = "";
        let fallbackText = "";

        try {
          for await (const event of responseStream) {
            if (event.type === "response.output_text.delta" && event.delta) {
              emittedText += event.delta;
              controller.enqueue(encoder.encode(event.delta));
              continue;
            }

            if (event.type === "response.output_text.done" && event.text) {
              fallbackText = event.text;
              continue;
            }

            if (event.type === "response.completed") {
              fallbackText ||= extractResponseOutputText(event.response);
            }
          }

          if (!emittedText.trim() && fallbackText.trim()) {
            controller.enqueue(encoder.encode(fallbackText));
          }

          controller.close();
        } catch (error) {
          controller.error(error);
        } finally {
          // Usage was already atomically reserved before streaming started.
        }
      },
    }),
    {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
      },
    },
  );
}
