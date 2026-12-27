// src/lib/groq.ts
import Groq from "groq-sdk";

// Create Groq client
const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY!,
});

const CANDIDATE_MODELS = [...new Set([process.env.GROQ_MODEL, "openai/gpt-oss-20b"].filter(Boolean) as string[])];

export async function chatWithGroq(prompt: string) {
  let lastErr: unknown = null;

  for (const model of CANDIDATE_MODELS) {
    try {
      const resp = await groq.chat.completions.create({
        model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0.7,
      });

      // Return the response text if successful
      return resp.choices?.[0]?.message?.content?.trim() ?? "";
    } catch (e) {
      lastErr = e;

      // If the model is decommissioned / not found, try next one
      if (
        e instanceof Error &&
        /model.*(not|no longer|decommission|found)/i.test(e.message)
      ) {
        console.warn(`⚠️ Model ${model} failed, trying next...`);
        continue;
      } else {
        break; // some other error → stop loop
      }
    }
  }

  // If all models failed → throw last error
  throw lastErr ?? new Error("All Groq models failed");
}

