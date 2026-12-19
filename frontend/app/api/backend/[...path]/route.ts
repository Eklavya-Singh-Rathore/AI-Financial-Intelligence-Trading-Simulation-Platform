// Authenticated proxy to the FastAPI backend. The browser calls same-origin
// /api/backend/*; this handler forwards the signed-in user's Supabase access
// token as a Bearer header (Phase 4), falling back to the server-side
// X-API-Key for local development. Credentials never reach the client.
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { LOCAL_GUEST_BACKEND, LOCAL_GUEST_COOKIE, LOCAL_GUEST_HEADER, supportsLocalGuest } from "@/lib/localGuest";

// Chat can wait for a provider after
// a Render cold start (~1 min) plus Hugging Face Space inference/wake-up.
// 300s is the Hobby-plan ceiling with Fluid compute enabled.
export const maxDuration = 300;

const BACKEND_URL = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
const API_KEY = process.env.BACKEND_API_KEY ?? "";
const LOCAL_WORKSPACE_BACKEND = process.env.ENABLE_LOCAL_WORKSPACE === "true" ? "http://127.0.0.1:8002" : null;
const MARKET_READS = new Set(["prices", "indicators", "profile", "financials", "earnings", "filings"]);
const WORKSPACE_ROUTES = new Set(["watchlists", "agents", "chat", "evaluation", "health"]);

function isWorkspaceRequest(req: NextRequest, route: string[]) {
  return WORKSPACE_ROUTES.has(route[0]) ||
    (req.method === "GET" && route.length === 2 && route[0] === "instruments" &&
      route[1] === "summary" && req.nextUrl.searchParams.has("watchlist_id"));
}

function canUseLocalMarketData(req: NextRequest, route: string[]) {
  if (req.method !== "GET" || route[0] !== "instruments") return false;
  if (route.length === 1) return true;
  if (route.length === 2 && route[1] === "summary") {
    return !req.nextUrl.searchParams.has("watchlist_id");
  }
  return route.length === 3 && MARKET_READS.has(route[2]);
}

async function userAccessToken(): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return null;
  const store = await cookies();
  const supabase = createServerClient(url, anon, {
    cookies: { getAll: () => store.getAll(), setAll: () => {} },
  });
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

async function proxy(req: NextRequest, path: string[]): Promise<NextResponse> {
  // An older deployed backend may still serve these routes.
  const route = path[0] === "api" && path[1] === "v1" ? path.slice(2) : path;
  if (
    route[0] === "simulation" || route[0] === "backtest" ||
    (route[0] === "instruments" && route[2] === "forecast")
  ) {
    return NextResponse.json({ detail: "Not found" }, { status: 404 });
  }

  const localPreview = supportsLocalGuest(req.nextUrl.hostname);
  const guestToken = req.headers.get(LOCAL_GUEST_HEADER);
  const pathAndQuery = path.map(encodeURIComponent).join("/") + req.nextUrl.search;

  const headers: Record<string, string> = {};
  const contentType = req.headers.get("content-type");
  if (contentType) headers["content-type"] = contentType;
  const idem = req.headers.get("idempotency-key");
  if (idem) headers["idempotency-key"] = idem;

  const token = guestToken ?? await userAccessToken();
  if (!token && req.cookies.get(LOCAL_GUEST_COOKIE)?.value === "1") {
    return NextResponse.json({ detail: "Sign in to access the backend." }, { status: 401 });
  }
  if (token) {
    headers["authorization"] = `Bearer ${token}`;
  } else if (API_KEY) {
    headers["x-api-key"] = API_KEY; // local-dev fallback only
  }

  const workspaceBackend = localPreview && !guestToken && token && isWorkspaceRequest(req, route)
    ? LOCAL_WORKSPACE_BACKEND : null;
  const endpoint = (guestToken && localPreview ? LOCAL_GUEST_BACKEND : workspaceBackend) ?? BACKEND_URL;
  const body =
    req.method === "GET" || req.method === "HEAD" ? undefined : await req.text();

  const useMarketFallback = localPreview && !guestToken && !!token &&
    canUseLocalMarketData(req, route);
  const fetchApi = async (base: string, signal?: AbortSignal) => {
    const upstream = await fetch(`${base.replace(/\/$/, "")}/${pathAndQuery}`, {
      method: req.method, headers, body, cache: "no-store", signal,
    });
    // These statuses cannot carry a body, including an empty string.
    const nullBody = upstream.status === 204 || upstream.status === 205 || upstream.status === 304;
    const responseHeaders = new Headers({
      "content-type": upstream.headers.get("content-type") ?? "application/json",
    });
    const retryAfter = upstream.headers.get("retry-after");
    if (retryAfter !== null) responseHeaders.set("retry-after", retryAfter);
    return new NextResponse(nullBody ? null : await upstream.text(), {
      status: upstream.status,
      headers: responseHeaders,
    });
  };
  let upstream: NextResponse | undefined;
  try {
    upstream = await fetchApi(endpoint, useMarketFallback ? AbortSignal.timeout(8000) : undefined);
  } catch {
    // A public market-data read can use the local snapshot if the host is down.
  }

  if (useMarketFallback && (!upstream || upstream.status === 429 || upstream.status >= 500)) {
    try {
      const local = await fetchApi(LOCAL_GUEST_BACKEND, AbortSignal.timeout(15000));
      if (local.ok) return local;
    } catch {
      // Keep the hosted error when the preview data is unavailable too.
    }
  }

  if (!upstream) {
    const detail = workspaceBackend ? "The local account backend is unavailable."
      : guestToken ? "The local guest backend is unavailable."
        : "backend unreachable - check BACKEND_URL / backend status";
    return NextResponse.json(
      { detail },
      { status: 502 },
    );
  }
  return upstream;
}

type Ctx = { params: Promise<{ path: string[] }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  return proxy(req, (await ctx.params).path);
}
export async function POST(req: NextRequest, ctx: Ctx) {
  return proxy(req, (await ctx.params).path);
}
export async function DELETE(req: NextRequest, ctx: Ctx) {
  return proxy(req, (await ctx.params).path);
}
export async function PATCH(req: NextRequest, ctx: Ctx) {
  return proxy(req, (await ctx.params).path);
}
