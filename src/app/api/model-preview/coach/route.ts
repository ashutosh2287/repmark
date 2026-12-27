import { createClient } from "@supabase/supabase-js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
export const runtime = "nodejs";

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404 });
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return new Response(null, { status: 401 });
  const auth = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await auth.auth.getUser(token);
  if (error || !data.user) return new Response(null, { status: 401 });
  const body = await request.json().catch(() => null);
  const conversation = Array.isArray(body?.messages);
  if (conversation) {
    if (!body.messages.length || body.messages.length > 12 || body.messages.at(-1)?.role !== "user" ||
        body.messages.some((m: {role?: string; content?: string}) =>
          !m || !["user","assistant"].includes(m.role ?? "") || typeof m.content !== "string" || !m.content.trim() || m.content.length > 12000)) {
      return Response.json({error:"Invalid conversation."},{status:400});
    }
  } else if (![1,2,3].includes(body?.sample)) return new Response(null,{status:400});
  try {
    const args = conversation ? ["--conversation"] : ["--sample",String(body.sample)];
    const job = run("python", ["-X","utf8","-B","-m","ai.coach.evaluation.connected_preview",...args],
      { timeout:135000, windowsHide:true, signal:request.signal });
    if (conversation) {
      const messages = body.messages.map(({role,content}: {role:string; content:string}) => ({role,content}));
      const profile = body.context ?? {};
      job.child.stdin?.end(JSON.stringify({messages, context:{
        goals:Array.isArray(profile.goals) ? profile.goals.filter((v:unknown)=>typeof v==="string").slice(0,8).map((v:string)=>v.slice(0,80)) : [],
        level:String(profile.level ?? "").slice(0,80), equipment:String(profile.equipment ?? "").slice(0,80)
      }}));
    }
    const result = JSON.parse((await job).stdout);
    if (result.error) return Response.json({error:result.error},{status:422});
    if (result.answer) return conversation
      ? new Response(JSON.stringify({delta:result.answer})+"\n",{headers:{"Content-Type":"application/x-ndjson"}})
      : Response.json({answer:result.answer});
  } catch { /* The local model or Python runtime may be offline. */ }
  return Response.json({ error: conversation ? "Local Coach could not answer. Check that Ollama is running and retry." : "Local Coach could not complete this sample." }, { status: 503 });
}
