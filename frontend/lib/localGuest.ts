import { ApiHttpError } from "./apiRetry.mjs";

export const LOCAL_GUEST_COOKIE = "finintel_local_guest";
export const LOCAL_GUEST_HEADER = "x-finintel-guest-session";
export const LOCAL_GUEST_BACKEND = "http://127.0.0.1:8001";
const GUEST_TAB = "finintel_guest_tab";
let workspace: Promise<string> | undefined;

export function supportsLocalGuest(hostname: string) {
  return process.env.NODE_ENV === "development" &&
    ["localhost", "127.0.0.1", "[::1]", "::1"].includes(hostname);
}

export function isGuestWorkspace() {
  return typeof window !== "undefined" &&
    sessionStorage.getItem(GUEST_TAB) === "1";
}

export function enterGuestWorkspace() {
  sessionStorage.setItem(GUEST_TAB, "1");
}

export function exitGuestWorkspace() {
  leaveGuestWorkspace("/login");
}

export function leaveGuestWorkspace(destination: "/" | "/login") {
  closeGuestSession();
  sessionStorage.removeItem(GUEST_TAB);
  window.location.assign(destination);
}

export function getGuestSession() {
  workspace ??= fetch("/api/guest", { method: "PUT", cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new ApiHttpError(response, error?.error ?? "The guest workspace could not be started. Please try again.");
      }
      const body = await response.json();
      if (typeof body.token !== "string") throw new Error("Could not start the guest workspace.");
      return body.token;
    })
    .catch((error) => {
      workspace = undefined;
      throw error;
    });
  return workspace;
}

export function closeGuestSession() {
  const existing = workspace;
  workspace = undefined;
  if (existing) {
    void existing.then((token) => fetch("/api/guest", {
      method: "DELETE",
      headers: { [LOCAL_GUEST_HEADER]: token },
      keepalive: true,
    })).catch(() => {});
  }
}
