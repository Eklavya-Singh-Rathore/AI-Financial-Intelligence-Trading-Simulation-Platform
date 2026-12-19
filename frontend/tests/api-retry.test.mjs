import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiHttpError, apiRetryDelay, retryApiQuery } from "../lib/apiRetry.mjs";

function httpError(status, retryAfter) {
  const headers = retryAfter === undefined ? {} : { "Retry-After": retryAfter };
  return new ApiHttpError(new Response(null, { status, headers }), "Request failed");
}

test("temporary backend failures retry with bounded backoff", () => {
  for (const status of [429, 502, 503, 504]) {
    const error = httpError(status);
    assert.equal(retryApiQuery(0, error), true);
    assert.equal(retryApiQuery(1, error), true);
    assert.equal(retryApiQuery(2, error), false);
    assert.equal(apiRetryDelay(0, error), 12_000);
    assert.equal(apiRetryDelay(1, error), 30_000);
  }
});

test("honors Retry-After in seconds or as an HTTP date", () => {
  const seconds = httpError(429, "20");
  assert.equal(retryApiQuery(0, seconds), true);
  const delay = apiRetryDelay(0, seconds);
  assert.ok(delay > 18_000 && delay <= 20_000);

  const retryAt = new Date(Date.now() + 120_000).toUTCString();
  assert.equal(retryApiQuery(0, httpError(429, retryAt)), false);
  assert.equal(apiRetryDelay(0, httpError(503, "invalid")), 12_000);
});

test("does not retry a permanent HTTP client error", () => {
  assert.equal(retryApiQuery(0, httpError(401)), false);
  assert.equal(retryApiQuery(0, httpError(404)), false);
  assert.equal(retryApiQuery(0, new TypeError("Failed to fetch")), true);
});
