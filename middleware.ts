// middleware.ts
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Server-side guard: redirect to /signin when cookie 'aigym_user' is absent.
 * For production, replace this with a secure session check.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Allow public pages and static assets
  const PUBLIC_PATHS = [
    "/signin",
    "/register",
    "/privacy",
    "/favicon.ico",
    "/manifest.webmanifest",
    "/apple-icon.png",
    "/repmark-",
    "/sw.js",
    "/workbox-",
    "/fallback-",
    "/offline.html",
    "/gym-bg.jpg",
    "/gym-bg.webp",
    "/gym-bg-mobile.webp",
    "/robots.txt",
    "/sitemap.xml",
    "/_next",
    "/assets",
    "/api",
  ];
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // If cookie 'aigym_user' exists, allow
  const cookie = req.cookies.get("aigym_user");
  if (cookie) {
    return NextResponse.next();
  }

  // otherwise redirect to /signin
  const signInUrl = req.nextUrl.clone();
  signInUrl.pathname = "/signin";
  signInUrl.searchParams.set("redirect", pathname);
  return NextResponse.redirect(signInUrl);
}

// Apply middleware to all routes
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

