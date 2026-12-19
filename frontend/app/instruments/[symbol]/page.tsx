"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Bot } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { BenchmarkComparison } from "@/components/chart/BenchmarkComparison";
import { TradingChart } from "@/components/chart/TradingChart";
import { ResearchSection } from "@/components/ResearchSection";
import { WatchlistStar } from "@/components/WatchlistStar";
import { Button, ErrorBoundary } from "@/components/ui";
import { api, fmtNum, type IndicatorPoint, type PriceBar } from "@/lib/api";
import { DEFAULT_INTERVAL, isIntradayInterval } from "@/lib/chartIntervals.mjs";
import { INDICATOR_IDS, backendNames } from "@/lib/indicators";
import { loadEnabledIndicators, saveEnabledIndicators } from "@/lib/chartPresets.mjs";
import { supportResistance } from "@/lib/supportResistance.mjs";

const NO_BARS: PriceBar[] = [];
const NO_INDICATORS: IndicatorPoint[] = [];

export default function InstrumentPage() {
  const { symbol: raw } = useParams<{ symbol: string }>();
  const symbol = decodeURIComponent(raw);
  const router = useRouter();
  // Chart interval (Phase 6.5): daily by default; intraday grains fetch from yfinance.
  const [interval, setChartInterval] = useState<string>(DEFAULT_INTERVAL);
  const intraday = isIntradayInterval(interval);
  // Enabled indicators (Phase 6.5): default set, then hydrate from localStorage.
  const [enabled, setEnabled] = useState<string[]>(["sma", "rsi"]);
  useEffect(() => {
    setEnabled(loadEnabledIndicators(INDICATOR_IDS, ["sma", "rsi"]));
  }, []);
  const changeIndicators = (ids: string[]) => {
    setEnabled(ids);
    saveEnabledIndicators(ids);
  };
  // Always request rsi (for the header badge) plus the enabled indicators.
  const indicatorNames = backendNames([...new Set(["rsi", ...enabled])]);
  // Support and resistance use the active interval.
  const [showSR, setShowSR] = useState(false);
  const [comparing, setComparing] = useState(false);

  // 2000 bars covers the daily 3Y/MAX presets and a full intraday window.
  const prices = useQuery({
    queryKey: ["prices", symbol, interval],
    queryFn: () => api.prices(symbol, 2000, interval),
  });
  // Backfill status for freshly tracked symbols (Phase 6): poll while queued/running.
  const track = useQuery({
    queryKey: ["trackStatus", symbol],
    queryFn: () => api.trackStatus(symbol),
    retry: false,
    refetchInterval: (q) =>
      q.state.data && ["queued", "running"].includes(q.state.data.status) ? 2500 : false,
  });
  const backfilling = track.data && ["queued", "running"].includes(track.data.status);
  const indicators = useQuery({
    queryKey: ["indicators", symbol, interval, indicatorNames],
    queryFn: () => api.indicators(symbol, indicatorNames, interval),
  });
  const startRun = useMutation({
    mutationFn: () => api.startRun(symbol),
    onSuccess: (run) => router.push(`/agents/${run.id}`),
  });

  const rsiLast = indicators.data?.points.at(-1)?.values["rsi_14"];
  const latestBar = prices.data?.bars.at(-1);
  const profile = useQuery({
    queryKey: ["profile", symbol],
    queryFn: () => api.profile(symbol),
    staleTime: 5 * 60_000,
  });
  const company = profile.data?.profile.longName ?? profile.data?.profile.shortName;
  const watchlists = useQuery({ queryKey: ["watchlists"], queryFn: api.watchlists });
  const srLevels = useMemo(() => {
    if (!showSR) return [];
    return supportResistance(prices.data?.bars ?? [], { window: 5, max: 3 }).map((l) => ({
      price: l.price,
      label: l.kind === "resistance" ? "R" : "S",
      color: (l.kind === "resistance" ? "loss" : "gain") as "loss" | "gain",
    }));
  }, [showSR, prices.data]);

  return (
    <div className="space-y-6">
      <Link href="/" className="inline-flex items-center gap-2 text-sm text-ink-2 hover:text-ink hover:underline">
        <ArrowLeft size={14} aria-hidden="true" /> Dashboard
      </Link>
      <div className="page-heading">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="page-title">{symbol}</h1>
            <WatchlistStar symbol={symbol} watchlists={watchlists.data ?? []} size={17} neutral />
          </div>
          {typeof company === "string" && company !== symbol && <p className="mt-2 text-sm text-ink-2">{company}</p>}
          <p className="text-sm text-ink-2">
            RSI(14): <span className={clsx("tabular", (rsiLast ?? 50) > 70 ? "text-loss" : (rsiLast ?? 50) < 30 ? "text-gain" : "")}>{fmtNum(rsiLast ?? null)}</span>
          </p>
        </div>
        {latestBar && (
          <div className="sm:text-right">
            <p className="tabular text-2xl font-semibold">{fmtNum(latestBar.close)}</p>
            <p className="text-xs text-ink-3">{interval} close · {latestBar.date.slice(0, 10)}</p>
          </div>
        )}
      </div>
      {startRun.error && <p className="text-sm text-loss">{String(startRun.error)}</p>}
      {backfilling && (
        <div className="rounded-md border border-accent/30 bg-accent/5 p-2.5 text-sm text-accent">
          Backfilling price history… the chart will fill in shortly.
        </div>
      )}

      <ErrorBoundary label="Chart">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Chart view">
        <Button variant={comparing ? "outline" : "primary"} size="sm" aria-pressed={!comparing} onClick={() => setComparing(false)}>
          Price chart
        </Button>
        <Button variant={comparing ? "primary" : "outline"} size="sm" aria-pressed={comparing} onClick={() => setComparing(true)}>
          Compare returns
        </Button>
      </div>
      {comparing && <BenchmarkComparison key={symbol} symbol={symbol} />}
      <div className="space-y-2" hidden={comparing}>
          {intraday && (
            <span className="text-xs text-ink-3">
              intraday ({interval}) from yfinance — delayed, recent window
            </span>
          )}
        <label className="flex w-fit items-center gap-2 py-1 text-sm text-ink-2">
          <input type="checkbox" checked={showSR} onChange={(e) => setShowSR(e.target.checked)} />
          Support / resistance overlay
        </label>
        <TradingChart
          bars={prices.data?.bars ?? NO_BARS}
          indicators={indicators.data?.points ?? NO_INDICATORS}
          interval={interval}
          onIntervalChange={setChartInterval}
          enabled={enabled}
          onEnabledChange={changeIndicators}
          symbol={symbol}
          levels={srLevels}
          emptyMessage={prices.isError ? "Could not load price history." : prices.isLoading ? "Loading price history…" : undefined}
          retry={prices.isError ? () => { void prices.refetch(); } : undefined}
        />
      </div>
      </ErrorBoundary>

      <ErrorBoundary label="Research">
        <ResearchSection
          key={symbol}
          symbol={symbol}
          action={
            <Button onClick={() => startRun.mutate()} disabled={startRun.isPending}>
              <Bot size={15} aria-hidden="true" /> {startRun.isPending ? "Queuing…" : "Analyze with agents"}
            </Button>
          }
        />
      </ErrorBoundary>
    </div>
  );
}
