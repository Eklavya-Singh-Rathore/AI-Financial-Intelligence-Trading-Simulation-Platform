import { setTimeout as delay } from "node:timers/promises";

const STARTUP_BUDGET_MS = 95_000;

/**
 * Wait for the API and database during an explicit entry request.
 * Retrying the read-only probe avoids allocating duplicate guest workspaces.
 * @param {string} base
 * @param {{signal: AbortSignal, budgetMs?: number, intervalMs?: number}} options
 */
export async function waitForBackend(base, { signal, budgetMs = STARTUP_BUDGET_MS, intervalMs = 2_000 }) {
  const deadline = performance.now() + budgetMs;
  const startupSignal = AbortSignal.any([signal, AbortSignal.timeout(budgetMs)]);
  while (!startupSignal.aborted) {
    const remaining = Math.ceil(deadline - performance.now());
    if (remaining <= 0) break;
    try {
      const response = await fetch(`${base.replace(/\/$/, "")}/health`, {
        cache: "no-store",
        signal: AbortSignal.any([startupSignal, AbortSignal.timeout(Math.min(15_000, remaining))]),
      });
      if (response.ok && response.headers.get("content-type")?.includes("application/json")) {
        const health = await response.json();
        if (health.status === "ok" && health.database === "ok") return true;
        if (health.database === "not_configured") return false;
      } else {
        await response.body?.cancel();
        if (response.status >= 400 && response.status < 500 && response.status !== 429) return false;
      }
    } catch {
      // Render can time out the first request while starting the service.
    }
    try {
      await delay(intervalMs, undefined, { signal: startupSignal });
    } catch {
      break;
    }
  }
  return false;
}
