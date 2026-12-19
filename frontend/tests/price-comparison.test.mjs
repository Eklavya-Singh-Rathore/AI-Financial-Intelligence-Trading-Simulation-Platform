import assert from "node:assert/strict";
import test from "node:test";
import { compareCloses } from "../lib/priceComparison.mjs";

function bar(date, close, adj_close = null) {
  return { date, close, adj_close };
}

test("comparison rebases over shared sessions and uses consistent close data", () => {
  const stock = [
    bar("2026-05-01", 100, 80),
    bar("2026-05-02", 120, 90),
    bar("2026-05-03", 122, 93),
    bar("2026-05-04", 140, 99),
  ];
  const benchmark = [
    bar("2026-05-02", 100, 95),
    bar("2026-05-04", 125),
    bar("2026-05-05", 140, 140),
  ];
  const result = compareCloses(stock, benchmark);
  assert.equal(result.from, "2026-05-02");
  assert.equal(result.to, "2026-05-04");
  assert.equal(result.stock.adjusted, true);
  assert.deepEqual(result.stock.points.map(({ date }) => date), ["2026-05-02", "2026-05-04"]);
  assert.deepEqual(result.stock.points.map(({ value }) => Math.round(value)), [0, 10]);
  assert.equal(result.benchmark.adjusted, false);
  assert.deepEqual(result.benchmark.points.map(({ value }) => value), [0, 25]);
});

test("presets rebase on the visible range and require at least two shared sessions", () => {
  const days = [bar("2026-01-20", 10), bar("2026-02-02", 40), bar("2026-03-02", 60)];
  const result = compareCloses(days, days, "1M");
  assert.equal(result.from, "2026-02-02");
  assert.deepEqual(result.stock.points.map(({ value }) => value), [0, 50]);
  assert.equal(compareCloses(days.slice(0, 2), days.slice(1)), null);
});
