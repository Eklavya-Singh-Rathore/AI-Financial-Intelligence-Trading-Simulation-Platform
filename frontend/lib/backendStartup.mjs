import { setTimeout as delay } from "node:timers/promises";
import { ApiHttpError, apiRetryDelay } from "./apiRetry.mjs";

const STARTUP_BUDGET_MS = 125_000;
// Render can hold the wake-up request open until the free instance starts.
const PROBE_TIMEOUT_MS = 75_000;

/**
 * Wait for the API and database during an explicit entry request.
 * Retrying the read-only probe avoids allocating duplicate guest workspaces.
 * @param {string} base
 * @param {{signal: AbortSignal, budgetMs?: number, intervalMs?: number}} options
 */
export async function waitForBackend(base, { signal, budgetMs = STARTUP_BUDGET_MS, intervalMs = 2_000 }) {
  const started = performance.now();
  const deadline = started + budgetMs;
  const startupSignal = AbortSignal.any([signal, AbortSignal.timeout(budgetMs)]);
  let attempts = 0;
  let lastResult = "no response";
  while (!startupSignal.aborted) {
    const remaining = Math.ceil(deadline - performance.now());
    if (remaining <= 0) break;
    attempts++;
    let waitMs = intervalMs;
    try {
      const response = await fetch(`${base.replace(/\/$/, "")}/health`, {
        cache: "no-store",
        signal: AbortSignal.any([startupSignal, AbortSignal.timeout(Math.min(PROBE_TIMEOUT_MS, remaining))]),
      });
      lastResult = `HTTP ${response.status}`;
      if (response.ok && response.headers.get("content-type")?.includes("application/json")) {
        const health = await response.json();
        if (health.status === "ok" && health.database === "ok") return true;
        lastResult = "database not ready";
        if (health.database === "not_configured") break;
      } else {
        await response.body?.cancel();
        if (response.status === 429) {
          waitMs = Math.max(waitMs, apiRetryDelay(0, new ApiHttpError(response, "Backend startup rate limited")));
        }
        if (response.status >= 400 && response.status < 500 && response.status !== 429) break;
      }
    } catch (error) {
      lastResult = error instanceof Error && error.name === "TimeoutError" ? "probe timed out" : "probe failed";
    }
    try {
      await delay(waitMs, undefined, { signal: startupSignal });
    } catch {
      break;
    }
  }
  if (!signal.aborted) {
    console.warn("FinIntel backend startup did not reach readiness", {
      attempts, lastResult, elapsedMs: Math.round(performance.now() - started),
    });
  }
  return false;
}
