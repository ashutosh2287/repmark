import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { summarizeTrainingSession } from "@/lib/training-totals";
import { workoutSchema } from "@/lib/workout-log";

const fields = "payload,version,created_at";
const json = (body: unknown, status = 200) => Response.json(body, {
  status, headers: {"Cache-Control":"private, no-store"},
});
const dbError = (code?: string) => code === "PGRST205" || code === "42P01"
  ? json({error:"Cloud workout storage is not configured yet."}, 503)
  : json({error:"Workout storage is temporarily unavailable."}, 503);

async function handle(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return json({error:"Sign in to sync workouts."}, 401);
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
    auth:{persistSession:false,autoRefreshToken:false},
    global:{headers:{Authorization:"Bearer "+token}},
  });
  const {data:{user},error:authError} = await supabase.auth.getUser(token);
  if (authError || !user) return json({error:"Your session could not be verified. Sign in again if it has expired."},
    authError?.status && authError.status >= 500 ? 503 : 401);

  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  const table = supabase.from("workout_log");
  if (request.method === "GET") {
    if(params.get("view")==="capabilities")return json({groupedSets:true});
    const page = z.coerce.number().int().min(0).max(100000).safeParse(params.get("page") ?? 0);
    if (!page.success) return json({error:"Invalid page."},400);
    const offset = page.data * 50;
    const summary=params.get("view")==="training";
    const query=table.select(fields).eq("user_id",user.id);
    if(summary)query.eq("kind","session");
    const {data,error} = await query
      .order("workout_date",{ascending:false}).order("id").range(offset,offset+49);
    if (error) return dbError(error.code);
    if(summary)return json({items:data.map(row=>summarizeTrainingSession(row.payload)),more:data.length===50});
    return json({items:data.map(row=>({workout:row.payload,version:row.version,createdAt:row.created_at})),more:data.length===50});
  }
  if (request.method === "POST") {
    const parsed = workoutSchema.safeParse(await request.json().catch(()=>null));
    if (!parsed.success) return json({error:parsed.error.issues[0].message},422);
    const workout = parsed.data;
    if (JSON.stringify(workout).length > 24000) return json({error:"This workout has too many details to save."},422);
    const {data,error} = await table.insert({
      user_id:user.id,id:workout.id,kind:workout.kind,workout_date:workout.date,payload:workout,
    }).select(fields).single();
    if (!error) return json({workout:data.payload,version:data.version,createdAt:data.created_at},201);
    if (error.code !== "23505") return dbError(error.code);
    const existing = await table.select(fields).eq("user_id",user.id).eq("id",workout.id).single();
    if (existing.error) return dbError(existing.error.code);
    const normalized = workoutSchema.safeParse(existing.data.payload);
    if (!normalized.success || JSON.stringify(normalized.data) !== JSON.stringify(workout)) {
      return json({error:"A workout with that ID already exists."},409);
    }
    return json({workout:normalized.data,version:existing.data.version,createdAt:existing.data.created_at});
  }
  const version = z.coerce.number().int().min(1).max(2147483646).safeParse(request.headers.get("if-match"));
  if (!z.uuid().safeParse(id).success || !version.success) return json({error:"A valid workout ID and version are required."},400);
  if (request.method === "DELETE") {
    const {data,error} = await table.delete().eq("user_id",user.id).eq("id",id).eq("version",version.data).select("id");
    if (error) return dbError(error.code);
    if (data.length) return new Response(null,{status:204});
    const current = await table.select("id").eq("user_id",user.id).eq("id",id).maybeSingle();
    if (current.error) return dbError(current.error.code);
    return current.data ? json({error:"The workout changed elsewhere. Refresh before deleting."},412)
      : new Response(null,{status:204});
  }
  const parsed = workoutSchema.safeParse(await request.json().catch(()=>null));
  if (!parsed.success || parsed.data.id !== id || JSON.stringify(parsed.data).length > 24000) {
    return json({error:parsed.success ? "Invalid workout update." : parsed.error.issues[0].message},422);
  }
  const workout = parsed.data;
  const {data,error} = await table.update({
    payload:workout, workout_date:workout.date, version:version.data+1,
  }).eq("user_id",user.id).eq("id",id).eq("kind",workout.kind).eq("version",version.data).select(fields).maybeSingle();
  if (error) return dbError(error.code);
  if (!data) {
    const current = await table.select(fields).eq("user_id",user.id).eq("id",id).maybeSingle();
    if (current.error) return dbError(current.error.code);
    if (current.data?.version === version.data+1) {
      const saved = workoutSchema.safeParse(current.data.payload);
      if (saved.success && JSON.stringify(saved.data) === JSON.stringify(workout)) {
        return json({workout:saved.data,version:current.data.version,createdAt:current.data.created_at});
      }
    }
    return json({error:"This workout changed elsewhere. Your local edit is still available."},412);
  }
  return json({workout:data.payload,version:data.version,createdAt:data.created_at});
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;
