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

export async function middleware(request: NextRequest) {
  const integrated = rewriteIntegratedApp(request);
  if (integrated) return integrated;

  const { pathname } = request.nextUrl;

  if (
    pathname === "/nico-ai" ||
    pathname.startsWith("/nico-ai/") ||
    pathname === "/niko-ai" ||
    pathname.startsWith("/niko-ai/") ||
    pathname === "/neko-ai" ||
    pathname.startsWith("/neko-ai/") ||
    pathname === "/fun-quiz" ||
    pathname.startsWith("/fun-quiz/") ||
    pathname.startsWith("/api/niko")
  ) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  const host = (request.headers.get("host") || "").split(":")[0].toLowerCase();
  if (host === "ai.hassaan.meetshahbaz.pk" || host === "ai.localhost") {
    return NextResponse.redirect(new URL("https://hassaan.meetshahbaz.pk/", request.url));
  }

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

  const loggedIn = Boolean(session.isLoggedIn && session.userId && !session.pending2FA);

  if (!loggedIn && !isPublicAdminPath) {
    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("next", sanitizeNextPath(pathname));
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    "/",
    "/admin/:path*",
    "/api/admin/:path*",
    "/kidmind-ai",
    "/kidmind-ai/",
    "/kidmind-ai/admin",
    "/kidmind-ai/admin.html",
    "/flash-cards",
    "/flash-cards/",
    "/((?!_next/static|_next/image|favicon.ico|uploads/).*)",
  ],
};
