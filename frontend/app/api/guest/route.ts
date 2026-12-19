import { NextResponse } from "next/server";
import { LOCAL_GUEST_BACKEND, LOCAL_GUEST_COOKIE, LOCAL_GUEST_HEADER, supportsLocalGuest } from "@/lib/localGuest";

function sessionEndpoint(request: Request) {
  if (supportsLocalGuest(new URL(request.url).hostname)) {
    return LOCAL_GUEST_BACKEND + "/local-guest/session";
  }
  const backend = process.env.BACKEND_URL?.replace(/\/$/, "");
  return backend ? backend + "/guest/session" : null;
}

export function GET(request: Request) {
  const enabled = Boolean(sessionEndpoint(request));
  return NextResponse.json({ enabled, temporary: enabled });
}

export function POST(request: Request) {
  if (!sessionEndpoint(request)) {
    return NextResponse.json({ error: "Guest access is unavailable." }, { status: 503 });
  }
  const response = NextResponse.json({ ok: true, temporary: true });
  // Allows rendering the guest shell. The API requires a separate per-document token.
  response.cookies.set(LOCAL_GUEST_COOKIE, "1", {
    path: "/", sameSite: "lax", secure: new URL(request.url).protocol === "https:",
  });
  return response;
}

export async function PUT(request: Request) {
  const endpoint = sessionEndpoint(request);
  if (!endpoint) return NextResponse.json({ error: "Guest access is unavailable." }, { status: 503 });
  try {
    const upstream = await fetch(endpoint, {
      method: "PUT", cache: "no-store", signal: AbortSignal.timeout(100000),
    });
    const headers = new Headers({ "Cache-Control": "no-store" });
    const retryAfter = upstream.headers.get("retry-after");
    if (retryAfter !== null) headers.set("retry-after", retryAfter);
    if (!upstream.ok) {
      return NextResponse.json({ error: "The guest backend is unavailable." }, { status: upstream.status, headers });
    }
    return NextResponse.json(await upstream.json(), { status: upstream.status, headers });
  } catch {
    return NextResponse.json({ error: "The guest backend is unavailable." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  const endpoint = sessionEndpoint(request);
  const token = request.headers.get(LOCAL_GUEST_HEADER);
  if (endpoint && token) {
    try {
      await fetch(endpoint, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      });
    } catch { /* The backend expires disconnected sessions. */ }
  }
  return new Response(null, { status: 204 });
}

export const maxDuration = 120;
