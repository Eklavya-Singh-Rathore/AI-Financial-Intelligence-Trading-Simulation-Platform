import { visibleRangeFor } from "./chartRanges.mjs";

/** Compare on shared sessions only and use one consistent close basis per instrument. */
export function compareCloses(stock, benchmark, range = "MAX") {
  const valid = (value) => Number.isFinite(value) && value > 0;
  const pricesByDate = (bars) => new Map(
    bars.filter((bar) => valid(bar.close)).map((bar) => [bar.date.slice(0, 10), bar]),
  );
  const left = pricesByDate(stock);
  const right = pricesByDate(benchmark);
  const dates = [...left.keys()].filter((date) => right.has(date)).sort();
  const window = visibleRangeFor(dates, range);
  const shared = window ? dates.filter((date) => date >= window.from.slice(0, 10)) : dates;
  if (shared.length < 2) return null;

  const series = (prices) => {
    const useAdjusted = shared.every((date) => valid(prices.get(date).adj_close));
    const close = (date) => {
      const bar = prices.get(date);
      return useAdjusted ? bar.adj_close : bar.close;
    };
    const base = close(shared[0]);
    return { adjusted: useAdjusted, points: shared.map((date) => ({ date, value: (close(date) / base - 1) * 100 })) };
  };
  return { stock: series(left), benchmark: series(right), from: shared[0], to: shared.at(-1) };
}
