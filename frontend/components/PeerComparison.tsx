import { useQueries, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import { api, fmtNum, fmtPct, polarity } from "@/lib/api";

const GROUPS = [
  { label: "IT services", symbols: ["TCS", "INFY", "WIPRO", "HCLTECH", "TECHM"] },
  { label: "Private-sector banks", symbols: ["HDFCBANK", "ICICIBANK", "AXISBANK", "KOTAKBANK"] },
  { label: "Passenger-vehicle manufacturers", symbols: ["MARUTI", "TATAMOTORS", "M&M", "HYUNDAI"] },
];

export function PeerComparison({ symbol }: { symbol: string }) {
  const group = GROUPS.find(({ symbols }) => symbols.includes(symbol));
  const catalog = useQuery({
    queryKey: ["summary-all"],
    queryFn: () => api.summary({ limit: 500 }),
    enabled: !!group,
  });
  const tracked = new Map(catalog.data?.items.map((item) => [item.symbol, item]));
  const peers = group?.symbols.filter((candidate) => candidate !== symbol && tracked.has(candidate)).slice(0, 3) ?? [];
  const rows = peers.length ? [symbol, ...peers] : [];
  const earnings = useQueries({
    queries: rows.map((ticker) => ({
      queryKey: ["earnings", ticker],
      queryFn: () => api.earnings(ticker),
      staleTime: 5 * 60_000,
    })),
  });
  const profiles = useQueries({
    queries: rows.map((ticker) => ({
      queryKey: ["profile", ticker],
      queryFn: () => api.profile(ticker),
      staleTime: 5 * 60_000,
    })),
  });

  if (!group) return <p className="text-sm text-ink-2">A peer group is unavailable for this instrument.</p>;
  if (catalog.isLoading) return <p role="status" className="text-sm text-ink-2">Loading peers…</p>;
  if (catalog.isError) return <p role="alert" className="text-sm text-loss">Could not load peers.</p>;
  if (!peers.length) return <p className="text-sm text-ink-2">No other tracked companies in {group.label}.</p>;

  const targetPeriod = earnings[0]?.data?.latest?.period;
  const loading = [...earnings, ...profiles].some((query) => query.isLoading);
  const failed = [...earnings, ...profiles].some((query) => query.isError);
  const headers = ["Company", "Revenue YoY", "Operating margin", "P/E (TTM)"];

  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-semibold">{group.label}</h3>
        <p className="mt-1 text-xs text-ink-2">
          {targetPeriod ? `Quarter ended ${targetPeriod} across the selected companies.` : "Quarterly metrics use the selected company’s latest available reporting period."}
          {" "}Trailing P/E is the latest available.
        </p>
      </div>
      {loading && <p role="status" className="text-xs text-ink-2">Loading company figures…</p>}
      {failed && <p role="status" className="text-xs text-ink-2">Some company figures could not be loaded.</p>}
      <div role="region" aria-label="Peer comparison table" tabIndex={0} className="overflow-x-auto border-y border-line">
        <table className="w-full min-w-max text-sm">
          <thead className="bg-surface-2">
            <tr>
              {headers.map((header, i) => (
                <th key={header} scope="col" className={clsx("px-3 py-2 font-medium", i ? "text-right" : "text-left")}>{header}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((ticker, i) => {
              const quarter = earnings[i]?.data?.quarters.find((q) => q.period === targetPeriod);
              const pe = profiles[i]?.data?.profile.trailingPE;
              const margin = quarter?.operating_margin_pct;
              return (
                <tr key={ticker} className={i === 0 ? "bg-surface-2" : undefined}>
                  <th scope="row" className="px-3 py-2 text-left font-medium">
                    {i === 0 ? ticker : (
                      <Link href={`/instruments/${encodeURIComponent(ticker)}`} className="underline decoration-line underline-offset-4 hover:decoration-ink">
                        {ticker}
                      </Link>
                    )}
                  </th>
                  <td className={clsx("px-3 py-2 text-right tabular", polarity(quarter?.revenue_yoy_pct))}>{fmtPct(quarter?.revenue_yoy_pct)}</td>
                  <td className="px-3 py-2 text-right tabular">{margin != null ? `${fmtNum(margin)}%` : "–"}</td>
                  <td className="px-3 py-2 text-right tabular">{typeof pe === "number" && pe > 0 ? `${fmtNum(pe, 1)}×` : "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
