import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getIronSession } from "iron-session";
import { AUTH_COOKIE_NAME, sanitizeNextPath, type AuthSessionData } from "@/lib/auth-shared";

function rewriteIntegratedApp(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/kidmind-ai" || pathname === "/kidmind-ai/") {
    return NextResponse.rewrite(new URL("/kidmind-ai/index.html", request.url));
  }

  if (pathname === "/flash-cards" || pathname === "/flash-cards/") {
    return NextResponse.rewrite(new URL("/flash-cards/index.html", request.url));
  }

  return null;
}

function rewriteNikoHost(request: NextRequest) {
  const host = (request.headers.get("host") || "").split(":")[0].toLowerCase();
  const isNikoHost = host === "ai.hassaan.meetshahbaz.pk" || host === "ai.localhost";
  if (!isNikoHost) return null;

  const { pathname } = request.nextUrl;
  if (
    pathname.startsWith("/api") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/uploads") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/niko-ai") ||
    pathname.startsWith("/nico-ai") ||
    pathname.startsWith("/neko-ai")
  ) {
    return null;
  }

  const destination = pathname === "/" ? "/nico-ai" : `/nico-ai${pathname}`;
  return NextResponse.rewrite(new URL(destination, request.url));
}

export async function middleware(request: NextRequest) {
  const integrated = rewriteIntegratedApp(request);
  if (integrated) return integrated;

  const nikoHost = rewriteNikoHost(request);
  if (nikoHost) return nikoHost;

  const { pathname } = request.nextUrl;

  // Block direct access to static KidMind admin HTML — use portfolio /admin instead.
  if (pathname === "/kidmind-ai/admin.html" || pathname === "/kidmind-ai/admin") {
    return NextResponse.redirect(new URL("/admin", request.url));
  }

  if (pathname.startsWith("/api/admin")) {
    const password = process.env.SESSION_SECRET;
    if (!password || password.length < 32) {
      return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
    }
    const response = NextResponse.next();
    const session = await getIronSession<AuthSessionData>(request, response, {
      cookieName: AUTH_COOKIE_NAME,
      password,
      cookieOptions: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
      },
    });
    const loggedIn = Boolean(session.isLoggedIn && session.userId && !session.pending2FA);
    if (!loggedIn) {
      return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
    }
    return response;
  }

  const isNicoAdminPath =
    pathname === "/neko-ai/admin" ||
    pathname.startsWith("/neko-ai/admin/") ||
    pathname === "/nico-ai/admin" ||
    pathname.startsWith("/nico-ai/admin/");
  if (isNicoAdminPath) {
    const response = NextResponse.next();
    const password = process.env.SESSION_SECRET;
    if (!password || password.length < 32) {
      return NextResponse.redirect(new URL("/nico-ai", request.url));
    }
    const session = await getIronSession<AuthSessionData>(request, response, {
      cookieName: AUTH_COOKIE_NAME,
      password,
      cookieOptions: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
      },
    });
    const loggedIn = Boolean(session.isLoggedIn && session.userId && !session.pending2FA);
    if (!loggedIn) {
      return NextResponse.redirect(new URL("/nico-ai", request.url));
    }
    // Role is re-checked from the database on the page and admin APIs.
    return response;
  }

  if (!pathname.startsWith("/admin")) {
    return NextResponse.next();
  }

  const isPublicAdminPath =
    pathname === "/admin/login" ||
    pathname.startsWith("/admin/login/") ||
    pathname === "/admin/forgot-password" ||
    pathname === "/admin/reset-password";

  const response = NextResponse.next();
  const password = process.env.SESSION_SECRET;

  if (!password || password.length < 32) {
    if (!isPublicAdminPath) {
      return NextResponse.redirect(new URL("/admin/login", request.url));
    }
    return response;
  }

  const session = await getIronSession<AuthSessionData>(request, response, {
    cookieName: AUTH_COOKIE_NAME,
    password,
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    },
  });

  // Middleware can only check session shape quickly; requireAdmin() re-checks DB role on pages/APIs.
  const loggedIn = Boolean(session.isLoggedIn && session.userId && !session.pending2FA);

  if (!loggedIn && !isPublicAdminPath) {
    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("next", sanitizeNextPath(pathname));
    return NextResponse.redirect(loginUrl);
  }

  // Cookie shape alone is not enough to treat the visitor as an admin.
  // A stale session can look logged-in here while requireAdmin() rejects it,
  // which previously bounced /admin and /admin/login in a redirect loop.
  return response;
}

export const config = {
  matcher: [
    "/",
    "/admin/:path*",
    "/api/admin/:path*",
    "/niko-ai",
    "/niko-ai/:path*",
    "/nico-ai",
    "/nico-ai/:path*",
    "/neko-ai",
    "/neko-ai/:path*",
    "/kidmind-ai",
    "/kidmind-ai/",
    "/kidmind-ai/admin",
    "/kidmind-ai/admin.html",
    "/flash-cards",
    "/flash-cards/",
    "/((?!_next/static|_next/image|favicon.ico|uploads/).*)",
  ],
};
