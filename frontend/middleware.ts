// Session guard: unauthenticated visitors are redirected to /login.
// Skipped entirely when Supabase env is absent (bare local dev).
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { LOCAL_GUEST_COOKIE } from "./lib/localGuest";

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname === "/icon" || pathname === "/login/confirm" || /^\/(?:portfolio|simulation)(?:\/|$)/.test(pathname)) {
    return NextResponse.next();
  }
  const guestPage = ["/", "/agents", "/chat", "/insights"].includes(pathname) ||
    /^\/(?:instruments|agents)\/[^/]+$/.test(pathname);
  if (guestPage && request.cookies.get(LOCAL_GUEST_COOKIE)?.value === "1") {
    return NextResponse.next();
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return NextResponse.next(); // auth not configured

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookies) => {
        cookies.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookies.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isLogin = request.nextUrl.pathname.startsWith("/login");
  const legacyGuestEmail = process.env.GUEST_EMAIL?.trim().toLowerCase();
  if (legacyGuestEmail && user?.email?.toLowerCase() === legacyGuestEmail) {
    await supabase.auth.signOut({ scope: "local" });
    if (isLogin) return response;
    const to = request.nextUrl.clone();
    to.pathname = "/login";
    const redirect = NextResponse.redirect(to);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }
  if (!user && !isLogin) {
    const to = request.nextUrl.clone();
    to.pathname = "/login";
    return NextResponse.redirect(to);
  }
  if (user && isLogin) {
    const to = request.nextUrl.clone();
    to.pathname = "/";
    return NextResponse.redirect(to);
  }
  return response;
}

export const config = {
  // Everything except static assets, the backend proxy (which enforces its own
  // auth by forwarding the user's Bearer token to FastAPI), and the guest
  // sign-in route (which must be reachable while unauthenticated to establish
  // the guest session — otherwise the guard would redirect it to /login).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/backend|api/guest).*)"],
};
