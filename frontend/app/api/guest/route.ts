import { NextResponse } from "next/server";
import { waitForBackend } from "@/lib/backendStartup.mjs";
import { LOCAL_GUEST_BACKEND, LOCAL_GUEST_COOKIE, LOCAL_GUEST_HEADER, supportsLocalGuest } from "@/lib/localGuest";

function guestBackend(request: Request) {
  if (supportsLocalGuest(new URL(request.url).hostname)) {
    return { base: LOCAL_GUEST_BACKEND, path: "/local-guest/session" };
  }
  const backend = process.env.BACKEND_URL?.replace(/\/$/, "");
  return backend ? { base: backend, path: "/guest/session" } : null;
}

function json(body: object, status = 200, retryAfter?: string) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (retryAfter) headers.set("Retry-After", retryAfter);
  return NextResponse.json(body, { status, headers });
}

function startingError() {
  return json({ error: "FinIntel could not get its workspace ready in time. Please try again." }, 503);
}

function guestResponse(request: Request, body: object) {
  const response = json(body);
  // This only opens the shell. API access still requires a per-document token.
  response.cookies.set(LOCAL_GUEST_COOKIE, "1", {
    path: "/", sameSite: "lax", secure: new URL(request.url).protocol === "https:",
  });
  return response;
}

export function GET(request: Request) {
  const backend = guestBackend(request);
  const origin = backend && URL.parse(backend.base);
  // Only expose the public Render health endpoint. Other backends are private
  // to the server and the application never forwards credentials in this probe.
  const wakeUrl = origin?.protocol === "https:" && origin.hostname.endsWith(".onrender.com")
    ? `${origin.origin}/health`
    : null;
  return json({ enabled: Boolean(backend), temporary: Boolean(backend), wakeUrl });
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("mode") === "account") {
    const local = supportsLocalGuest(url.hostname) && process.env.ENABLE_LOCAL_WORKSPACE === "true";
    const base = local ? "http://127.0.0.1:8002" : process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
    return await waitForBackend(base, { signal: request.signal }) ? json({ ready: true }) : startingError();
  }
  // Keep the entry route usable by tabs already running a previous frontend build.
  const backend = guestBackend(request);
  if (!backend || !await waitForBackend(backend.base, { signal: request.signal })) return startingError();
  return guestResponse(request, { ok: true, temporary: true });
}

export async function PUT(request: Request) {
  const backend = guestBackend(request);
  if (!backend) return json({ error: "Guest access is unavailable." }, 503);
  if (!await waitForBackend(backend.base, { signal: request.signal })) return startingError();
  try {
    const upstream = await fetch(backend.base + backend.path, {
      method: "PUT", cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return json(
        { error: "FinIntel could not create a guest workspace. Please try again." },
        upstream.status,
        upstream.headers.get("retry-after") ?? undefined,
      );
    }
    const body = await upstream.json();
    if (typeof body.token !== "string" || !body.token) return startingError();
    return guestResponse(request, { token: body.token });
  } catch {
    return startingError();
  }
}

export async function DELETE(request: Request) {
  const backend = guestBackend(request);
  const token = request.headers.get(LOCAL_GUEST_HEADER);
  if (backend && token) {
    try {
      await fetch(backend.base + backend.path, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      });
    } catch { /* The backend expires disconnected sessions. */ }
  }
  return new Response(null, { status: 204 });
}

export const maxDuration = 150;
