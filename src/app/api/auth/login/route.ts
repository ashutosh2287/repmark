import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Initialize Supabase client with environment variables
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "",
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""
);

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { email, password } = body as { email?: string; password?: string };

    if (!email || !password) {
      return NextResponse.json(
        { success: false, message: "Missing email or password" },
        { status: 400 }
      );
    }

    // Sign in user with Supabase
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password: password,
    });

    if (error || !data.user) {
      return NextResponse.json(
        { success: false, message: error?.message || "Invalid credentials" },
        { status: 401 }
      );
    }

    const user = data.user;

    // Optionally, set a cookie for session management (could set JWT or similar)
    const res = NextResponse.json(
      {
        success: true,
        user: { id: user.id, email: user.email, created_at: user.created_at },
        // Supabase session access token can be sent if needed:
        token: data.session?.access_token || null,
      },
      { status: 200 }
    );

    // Example: Set a secure cookie with the access token or session id if needed
    // res.cookies.set("sb-access-token", data.session?.access_token || "", {
    //   httpOnly: true,
    //   maxAge: 60 * 60 * 24, // 1 day
    //   path: "/",
    // });

    return res;
  } catch (err) {
    console.error("[api/auth/login] error", err);
    return NextResponse.json(
      { success: false, message: "Server error" },
      { status: 500 }
    );
  }
}
