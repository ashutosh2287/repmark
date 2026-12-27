import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import Groq from "groq-sdk";
import { coachSystemPrompt, coachCompletionParameters } from "@/lib/coach-prompt";
import { normalizeGoals, nutritionGoalLabels } from "@/lib/nutrition";

export const runtime = "nodejs";

const candidateModels = [process.env.GROQ_MODEL, "openai/gpt-oss-20b"].filter(Boolean) as string[];

export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Please sign in to use the AI Coach." }, { status: 401 });
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: "Your session has expired. Please sign in again." }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body || !Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 12 || body.messages.some((message: { role?: string; content?: string }) => !message || !["user", "assistant"].includes(message.role || "") || typeof message.content !== "string" || message.content.length > 12000)) {
    return NextResponse.json({ error: "Please provide a valid message." }, { status: 400 });
  }
  if (!process.env.GROQ_API_KEY) return NextResponse.json({ error: "The AI Coach is not configured." }, { status: 503 });

  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  const context = body.context || {};
  const goals = normalizeGoals(context.goals ?? context.goal).map(goal => nutritionGoalLabels[goal]);
  const profile = [`goals: ${goals.join(", ")}`, ...(["level", "equipment"] as const).map(key => `${key}: ${typeof context[key] === "string" ? context[key].slice(0, 100) : "not specified"}`)].join("; ");
  const messages: Groq.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: coachSystemPrompt(profile) },
    ...body.messages,
  ];

  for (const model of [...new Set(candidateModels)]) {
    try {
      const stream = await groq.chat.completions.create(coachCompletionParameters(model, messages), { signal: request.signal });
      const encoder = new TextEncoder();
      const readable = new ReadableStream({
        async start(controller) {
          try {
            for await (const chunk of stream) {
              const delta = chunk.choices[0]?.delta?.content;
              if (delta) controller.enqueue(encoder.encode(JSON.stringify({ delta }) + "\n"));
            }
            controller.enqueue(encoder.encode(JSON.stringify({ done: true }) + "\n"));
          } catch {
            if (!request.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify({ error: "The response was interrupted. Try again." }) + "\n"));
          } finally { controller.close(); }
        },
      });
      return new NextResponse(readable, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/model.*(decommission|no longer|not found|invalid)/i.test(message)) continue;
      if (error instanceof Groq.APIError && error.status === 429) return NextResponse.json({ error: "AI Coach usage limit reached. Try again later." }, { status: 429 });
      return NextResponse.json({ error: "The AI Coach is temporarily unavailable. Please try again." }, { status: 503 });
    }
  }
  return NextResponse.json({ error: "No configured AI model is available." }, { status: 503 });
}


