"use client";

import { useQuery } from "@tanstack/react-query";
import { ColorType, LineSeries, LineStyle, createChart } from "lightweight-charts";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmtPct, polarity, api } from "@/lib/api";
import { chartColors, toTime } from "@/lib/chart";
import { compareCloses } from "@/lib/priceComparison.mjs";

export function BenchmarkComparison({ symbol }: { symbol: string }) {
  const [range, setRange] = useState("1Y");
  const [benchmark, setBenchmark] = useState(symbol === "NIFTY50" ? "" : "NIFTY50");
  const { resolvedTheme } = useTheme();
  const target = useRef<HTMLDivElement>(null);
  const catalog = useQuery({
    queryKey: ["summary-all"],
    queryFn: () => api.summary({ limit: 500 }),
  });
  const stock = useQuery({ queryKey: ["prices", symbol, "1D"], queryFn: () => api.prices(symbol, 2000, "1D") });
  const other = useQuery({
    queryKey: ["prices", benchmark, "1D"],
    queryFn: () => api.prices(benchmark, 2000, "1D"),
    enabled: !!benchmark && benchmark !== symbol,
  });
  const comparison = useMemo(() => stock.data && other.data
    ? compareCloses(stock.data.bars, other.data.bars, range)
    : null, [stock.data, other.data, range]);
  const benchmarkInstrument = catalog.data?.items.find((item) => item.symbol === benchmark);
  const benchmarkLabel = benchmark === "NIFTY50" ? "Nifty 50"
    : benchmarkInstrument?.instrument_type === "index" ? benchmarkInstrument.display_name : benchmark;

  useEffect(() => {
    if (!target.current || !comparison) return;
    const palette = chartColors(target.current);
    const chart = createChart(target.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: palette.surface }, textColor: palette.ink3 },
      grid: { vertLines: { visible: false }, horzLines: { color: palette.border } },
      rightPriceScale: { borderColor: palette.border },
      timeScale: { borderColor: palette.border },
      localization: { priceFormatter: fmtPct },
    });
    const mainLine = chart.addSeries(LineSeries, { color: palette.accent, lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
    const benchmarkLine = chart.addSeries(LineSeries, {
      color: palette.ink3, lineWidth: 2, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false,
    });
    mainLine.setData(comparison.stock.points.map(({ date, value }) => ({ time: toTime(date), value })));
    benchmarkLine.setData(comparison.benchmark.points.map(({ date, value }) => ({ time: toTime(date), value })));
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [comparison, resolvedTheme]);

  return (
    <section aria-label="Return comparison" className="min-w-0 border border-line">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-line p-3 text-sm">
        <label className="flex min-w-0 items-center gap-2">Compare with
          <select aria-label="Compare with" value={benchmark} onChange={(e) => setBenchmark(e.target.value)}
            className="max-w-40 rounded-sm border border-line bg-surface px-2 py-1.5">
            <option value="" disabled>Choose instrument</option>
            {symbol !== "NIFTY50" && <option value="NIFTY50">Nifty 50</option>}
            {catalog.data?.items.filter((i) => i.symbol !== symbol && i.symbol !== "NIFTY50" && i.last_close != null)
              .map((i) => <option key={i.symbol} value={i.symbol}>{i.instrument_type === "index" ? i.display_name : i.symbol}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">Range
          <select aria-label="Comparison range" value={range} onChange={(e) => setRange(e.target.value)}
            className="rounded-sm border border-line bg-surface px-2 py-1.5">
            {["1M", "3M", "6M", "1Y", "MAX"].map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      {comparison ? (
        <>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-3 py-3 text-sm">
            {[{ label: symbol, series: comparison.stock }, { label: benchmarkLabel, series: comparison.benchmark }].map(({ label, series }, index) => {
              const change = series.points.at(-1)?.value;
              return <p key={label}><span aria-hidden="true" className={index ? "text-ink-3" : "text-ink"}>{index ? "┄" : "━"}</span>{" "}
                {label} <strong className={polarity(change)}>{fmtPct(change)}</strong>
              </p>;
            })}
          </div>
          <div ref={target} className="h-[clamp(17rem,46vh,29rem)] min-w-0" />
          <p className="border-t border-line p-3 text-xs text-ink-2">
            {comparison.from} to {comparison.to} · Both series start at 0% on the first shared session.
            {" "}{comparison.stock.adjusted && comparison.benchmark.adjusted
              ? "Uses adjusted closes for both instruments."
              : "Uses raw closes where adjusted history is incomplete."}
          </p>
        </>
      ) : (
        <p role="status" className="p-4 text-sm text-ink-2">
          {!benchmark ? "Choose an instrument to compare with." : stock.isError || other.isError
            ? "Comparison history could not be loaded."
            : stock.isLoading || other.isLoading ? "Loading comparison history…" : "No overlapping closing prices in this range."}
        </p>
      )}
    </section>
  );
}
