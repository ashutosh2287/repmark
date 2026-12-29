import { createClient } from "@supabase/supabase-js";

const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const reply = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
});

function enabled() {
  return process.env.REPMARK_ACCOUNT_DELETION_ENABLED === "1" && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export const dynamic = "force-dynamic";

export function GET() {
  return reply({ enabled: enabled() });
}

export async function POST(request: Request) {
  if (!enabled()) return reply({ error: "Account deletion is not available yet." }, 503);
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return reply({ error: "Sign in to continue." }, 401);
  const body = await request.json().catch(() => null);
  if (body?.confirmation !== "DELETE" || typeof body.password !== "string" || !body.password || body.password.length > 1024) {
    return reply({ error: "Enter your password and DELETE to confirm." }, 400);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const reauth = createClient(url, anon, { auth });
  try {
    const { data: { user }, error: authError } = await reauth.auth.getUser(token);
    if (authError || !user?.email) return reply({ error: "Sign in again to continue." }, 401);
    const { data: verified, error: verificationError } = await reauth.auth.signInWithPassword({ email: user.email, password: body.password });
    if (verificationError || verified.user?.id !== user.id) {
      return reply({ error: "Password verification failed." }, 403);
    }
    // Dispose of the extra session created by the password check.
    const { error: signOutError } = await reauth.auth.signOut({ scope: "local" });
    if (signOutError) return reply({ error: "Could not verify the session. Retry later." }, 503);

    const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth });
    const photos = admin.storage.from("profile-photos");
    // Always reread from the start after removing a batch. Repeating a partially
    // completed request is safe, and the owner is derived from the verified token.
    for (let batch = 0; batch < 20; batch++) {
      const { data: objects, error: listError } = await photos.list(user.id, { limit: 100 });
      if (listError || !objects) throw Error("Could not list photos");
      if (!objects.length) {
        const { error } = await admin.auth.admin.deleteUser(user.id, false);
        if (error) throw Error("Could not remove account");
        return reply({ deleted: true });
      }
      if (objects.some(object => !/^[0-9a-f-]{36}\.jpg$/.test(object.name))) throw Error("Unexpected photo path");
      const { error: removeError } = await photos.remove(objects.map(object => user.id + "/" + object.name));
      if (removeError) throw Error("Could not remove photos");
    }
    throw Error("More photo batches remain");
  } catch {
    return reply({ error: "Deletion could not finish. Some photos may already have been removed. Sign in again and retry." }, 503);
  }
}
