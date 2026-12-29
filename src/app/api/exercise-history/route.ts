import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer (.+)$/i)?.[1] ?? request.headers.get("token");

  if (!token) {
    return NextResponse.json({ error: "No access token provided" }, { status: 401 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    }
  );

  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) {
    return NextResponse.json({ error: "Invalid access token" }, { status: 401 });
  }

  const pageParam=new URL(request.url).searchParams.get("page");
  const page=Number(pageParam??0);
  if(!Number.isSafeInteger(page)||page<0||page>100000) return NextResponse.json({error:"Invalid page"},{status:400});
  const { data, error } = await supabase
    .from("exercise_progress")
    .select("id, exercise, reps, duration, timestamp")
    .eq("user_id", user.id)
    .order("timestamp", { ascending: false })
    .order("id").range(page*100,page*100+99);

  if (error) {
    return NextResponse.json({ error: "Failed to fetch exercise history" }, { status: 500 });
  }

  return NextResponse.json(data);
}
