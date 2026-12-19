const TRANSIENT_STATUS = new Set([429, 502, 503, 504]);
const MAX_RETRY_WAIT_MS = 60_000;
const BACKOFF_MS = [12_000, 50_000];

export class ApiHttpError extends Error {
  /**
   * @param {Response} response
   * @param {string} message
   */
  constructor(response, message) {
    super(message);
    this.status = response.status;
    const retryAfter = response.headers.get("retry-after")?.trim();
    this.retryAt = retryAfter && /^\d+$/.test(retryAfter)
      ? Date.now() + Number(retryAfter) * 1000
      : retryAfter ? Date.parse(retryAfter) : NaN;
  }
}

/** @param {unknown} error */
export function isTemporaryApiError(error) {
  return error instanceof ApiHttpError && TRANSIENT_STATUS.has(error.status);
}

/**
 * @param {number} failureCount
 * @param {Error} error
 */
export function retryApiQuery(failureCount, error) {
  if (!(error instanceof ApiHttpError)) return failureCount === 0;
  if (isTemporaryApiError(error)) {
    return failureCount < BACKOFF_MS.length && !(error.retryAt - Date.now() > MAX_RETRY_WAIT_MS);
  }
  return error.status >= 500 && failureCount === 0;
}

/**
 * @param {number} failureCount
 * @param {Error} error
 */
export function apiRetryDelay(failureCount, error) {
  if (!(error instanceof ApiHttpError) || !isTemporaryApiError(error)) return 1000;
  const retryAfter = error.retryAt - Date.now();
  if (Number.isFinite(retryAfter)) return Math.max(1000, retryAfter);
  return BACKOFF_MS[Math.min(failureCount, BACKOFF_MS.length - 1)];
}
