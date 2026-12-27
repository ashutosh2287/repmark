// src/lib/supabase.ts
// Lightweight Supabase client for browser usage (Do NOT put service_role key here)
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

if (!supabaseUrl || !supabaseAnonKey) {
  // Optional helpful runtime warning during development
  if (typeof window !== "undefined") {
    // eslint-disable-next-line no-console
    console.warn(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables."
    );
  }
}

const applicationFetch: typeof fetch = async (input, init) => {
  if (typeof window === "undefined") return fetch(input, init);
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.origin !== new URL(supabaseUrl).origin || !/^\/(auth|rest)\/v1(?:\/|$)/.test(url.pathname)) {
    return fetch(request);
  }
  const proxy = new URL("/api/supabase" + url.pathname + url.search, window.location.origin);
  const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
  try {
    return await fetch(proxy, {
      method: request.method,
      headers: request.headers,
      body,
      signal: request.signal,
      cache: "no-store",
      credentials: "omit",
    });
  } catch (error) {
    // The auth client already retries 503 responses and preserves refresh tokens.
    // A rejected browser fetch otherwise produces a raw console error in auth-js.
    if (request.signal.aborted || !(error instanceof TypeError)) throw error;
    return new Response(JSON.stringify({
      message: "Connection temporarily unavailable. Please retry.",
      code: "connection_unavailable",
    }), {
      status: 503,
      statusText: "Service Unavailable",
      headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
    });
  }
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: applicationFetch },
});
export default supabase;
