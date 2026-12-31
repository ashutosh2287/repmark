import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

async function forward(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  if (!["auth", "rest"].includes(path[0]) || path[1] !== "v1" ||
      path.some(segment => !segment || segment === "." || segment === ".." || /[\\/]/.test(segment)) ||
      (path[0] === "auth" && path[2] === "admin")) {
    return NextResponse.json({ message: "Unsupported endpoint" }, { status: 404 });
  }

  if (request.method === "DELETE" && path.join("/") === "rest/v1/gym_attendance") {
    const parameters = request.nextUrl.searchParams;
    if ([...parameters].length !== 2 ||
        !/^eq\.[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(parameters.get("user_id") ?? "") ||
        !/^eq\.\d{4}-\d{2}-\d{2}$/.test(parameters.get("visit_date") ?? "")) {
      return NextResponse.json({ message: "An attendance deletion must specify one account and one date." }, { status: 400 });
    }
  }

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return NextResponse.json({ message: "Authentication service not configured" }, { status: 503 });
  const target = new URL(path.map(encodeURIComponent).join("/"), base.replace(/\/$/, "") + "/");
  target.search = request.nextUrl.search;

  const headers = new Headers();
  for (const name of ["apikey", "authorization", "content-type", "accept", "prefer", "range", "range-unit", "accept-profile", "content-profile", "x-client-info", "x-supabase-api-version"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer(),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(20000),
    });
    const responseHeaders = new Headers({ "Cache-Control": "private, no-store" });
    for (const name of ["content-type", "content-range", "range-unit", "preference-applied", "retry-after", "x-supabase-api-version"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return NextResponse.json(
      { message: "Supabase connection temporarily unavailable. Please retry.", code: "connection_unavailable" },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}

export const GET = forward;
export const HEAD = forward;
export const POST = forward;
export const PATCH = forward;
export const PUT = forward;
export const DELETE = forward;
