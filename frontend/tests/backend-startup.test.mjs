import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import { waitForBackend } from "../lib/backendStartup.mjs";

async function withBackend(responses, run) {
  let probes = 0;
  const server = createServer((req, res) => {
    assert.equal(req.method, "GET");
    assert.equal(req.url, "/health");
    const [status, contentType, body, waitMs, headers] = responses[Math.min(probes++, responses.length - 1)];
    const reply = () => {
      res.writeHead(status, { "content-type": contentType, ...headers });
      res.end(body);
    };
    if (waitMs) setTimeout(reply, waitMs);
    else reply();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    await run(`http://127.0.0.1:${server.address().port}`, () => probes);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

const options = () => ({ signal: new AbortController().signal, budgetMs: 800, intervalMs: 10 });
const ready = [200, "application/json", '{"status":"ok","database":"ok"}'];

test("waits through a Render wake page and database startup before opening the workspace", async () => {
  await withBackend([
    [503, "text/html", "Starting service"],
    [200, "text/html", "Starting service"],
    [200, "application/json", '{"status":"ok","database":"error: TimeoutError"}'],
    ready,
  ], async (url, probes) => {
    assert.equal(await waitForBackend(url, options()), true);
    assert.equal(probes(), 4);
  });
});

test("returns immediately when the first probe is ready", async () => {
  await withBackend([ready], async (url, probes) => {
    assert.equal(await waitForBackend(url, options()), true);
    assert.equal(probes(), 1);
  });
});

test("keeps a cold-start request connected while Render starts", async () => {
  await withBackend([[...ready, 150]], async (url, probes) => {
    assert.equal(await waitForBackend(url, options()), true);
    assert.equal(probes(), 1);
  });
});

test("respects the host's Retry-After before checking readiness again", async () => {
  await withBackend([[429, "text/plain", "Limited", 0, { "Retry-After": "10" }], ready], async (url, probes) => {
    assert.equal(await waitForBackend(url, { ...options(), budgetMs: 175 }), false);
    assert.equal(probes(), 1);
  });
});

test("stops at its deadline and a later visitor attempt can succeed", async () => {
  await withBackend([[503, "text/html", "Starting service"]], async (url, probes) => {
    assert.equal(await waitForBackend(url, { ...options(), budgetMs: 175 }), false);
    const count = probes();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(probes(), count);
  });
  await withBackend([ready], async (url) => {
    assert.equal(await waitForBackend(url, options()), true);
  });
});
