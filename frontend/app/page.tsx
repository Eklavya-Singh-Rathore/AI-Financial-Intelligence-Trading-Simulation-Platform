"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus, RefreshCw, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { MarketRibbon } from "@/components/MarketRibbon";
import { WatchlistManager } from "@/components/WatchlistManager";
import { WatchlistStar } from "@/components/WatchlistStar";
import {
  Button,
  EmptyState,
  Input,
  SkeletonRows,
  Sparkline,
  Tabs,
  Table,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
} from "@/components/ui";
import { api, fmtNum, fmtPct, polarity, type InstrumentSummary } from "@/lib/api";
import { isTemporaryApiError } from "@/lib/apiRetry.mjs";
import { nextSort, sortRows } from "@/lib/tableSort.mjs";
import { focusRing } from "@/lib/ui";

const PAGE_SIZE = 100;
const TYPE_CHIPS = ["equity", "index", "etf"] as const;

type SortState = { key: string; dir: "asc" | "desc" } | null;

export default function Dashboard() {
  const [tab, setTab] = useState("all");
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<SortState>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [manageOpen, setManageOpen] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => setPage(0), [qDebounced, types, tab]);

  const watchlists = useQuery({ queryKey: ["watchlists"], queryFn: api.watchlists });
  const indices = useQuery({
    queryKey: ["market-benchmarks"],
    queryFn: () => api.summary({ types: "index", limit: 100 }),
    staleTime: 60_000,
  });
  const market = useQuery({
    queryKey: ["market-breadth"],
    queryFn: () => api.summary({ types: "equity", limit: 500 }),
    staleTime: 60_000,
  });
  const summary = useQuery({
    queryKey: ["summary", qDebounced, types.join(","), tab, page],
    queryFn: () =>
      api.summary({
        q: qDebounced || undefined,
        types: types.length ? types.join(",") : undefined,
        watchlist_id: tab !== "all" ? tab : undefined,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      }),
  });
  const ingest = useMutation({
    mutationFn: api.ingest,
    onSuccess: () => setTimeout(() => {
      void summary.refetch();
      void indices.refetch();
      void market.refetch();
    }, 20_000),
  });
  const createList = useMutation({
    mutationFn: (name: string) => api.createWatchlist(name),
    onSuccess: (wl) => {
      watchlists.refetch();
      setCreating(false);
      setNewName("");
      setTab(wl.id);
    },
  });
  const deleteList = useMutation({
    mutationFn: (id: string) => api.deleteWatchlist(id),
    onSuccess: () => {
      watchlists.refetch();
      setTab("all");
    },
  });

  const items = useMemo(
    () => sortRows(summary.data?.items ?? [], sort) as InstrumentSummary[],
    [summary.data, sort],
  );
  const total = summary.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const breadth = useMemo(() => {
    const rows = market.data?.items ?? [];
    const date = rows.reduce<string | null>((latest, row) =>
      row.last_date && (!latest || row.last_date > latest) ? row.last_date : latest, null);
    let up = 0, down = 0, flat = 0;
    for (const r of rows) {
      if (r.change_1d_pct == null || r.last_date !== date) continue;
      if (r.change_1d_pct > 0) up++;
      else if (r.change_1d_pct < 0) down++;
      else flat++;
    }
    return { up, down, flat, covered: up + down + flat, date };
  }, [market.data]);
  const marketDate = breadth.date && new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(breadth.date));

  const tabItems = [
    { value: "all", label: "All instruments" },
    ...(watchlists.data ?? []).map((w) => ({
      value: w.id,
      label: w.name,
      count: w.symbols.length,
    })),
  ];
  const activeList = tab !== "all" ? (watchlists.data ?? []).find((w) => w.id === tab) : null;

  const sortableTh = (key: string, label: string, numeric = false) => (
    <Th
      numeric={numeric}
      sortable
      sortDir={sort?.key === key ? sort.dir : null}
      onSort={() => setSort(nextSort(sort, key))}
    >
      {label}
    </Th>
  );

  return (
    <div className="min-w-0">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h1 className="market-overview-title">Market overview</h1>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-ink-2">{marketDate ? `${marketDate} · Market close` : "Daily closing prices"}</p>
          <Button variant="outline" size="sm" onClick={() => ingest.mutate()} disabled={ingest.isPending}>
            <RefreshCw aria-hidden size={14} className={ingest.isPending ? "animate-spin motion-reduce:animate-none" : ""} />
            {ingest.isPending ? "Refreshing…" : ingest.isSuccess ? "Refresh queued" : "Refresh data"}
          </Button>
        </div>
      </header>
      <MarketRibbon indices={indices.data?.items ?? []} loading={indices.isLoading} />
      {ingest.error && <p role="alert" className="mt-3 text-sm text-loss">{ingest.error.message}</p>}

      <section aria-labelledby="market-breadth" className="grid gap-x-8 gap-y-4 border-b border-line py-6 md:grid-cols-[minmax(13rem,1fr)_minmax(0,2fr)] md:items-center">
        <div>
          <h2 id="market-breadth" className="text-base font-semibold">1-day market breadth</h2>
          {market.data && (
            <p className="mt-1 text-xs text-ink-2">{breadth.covered} of {market.data.total} tracked equities on the latest session</p>
          )}
        </div>
        {breadth.covered > 0 ? (
          <div>
            <div aria-hidden="true" className="flex h-2.5 overflow-hidden bg-surface-3">
              <span className="bg-gain" style={{ flexGrow: breadth.up }} />
              <span className="bg-ink-3" style={{ flexGrow: breadth.flat }} />
              <span className="bg-loss" style={{ flexGrow: breadth.down }} />
            </div>
            <dl className="mt-2.5 grid grid-cols-3 gap-2 text-center text-xs sm:text-sm">
              <div><dt className="inline text-ink-2">Advancing{" "}</dt><dd className="tabular inline font-medium text-gain">{breadth.up}</dd></div>
              <div><dt className="inline text-ink-2">Unchanged{" "}</dt><dd className="tabular inline font-medium">{breadth.flat}</dd></div>
              <div><dt className="inline text-ink-2">Declining{" "}</dt><dd className="tabular inline font-medium text-loss">{breadth.down}</dd></div>
            </dl>
          </div>
        ) : (
          <p className="text-sm text-ink-2">{market.isLoading ? "Loading market breadth…" : "Market breadth unavailable."}</p>
        )}
      </section>

      <section aria-labelledby="instrument-list" className="mt-7 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="instrument-list" className="market-instruments-title">Instruments</h2>
          {summary.data && (
            <span className="tabular text-xs text-ink-2">
              {total.toLocaleString("en-IN")} {total === 1 ? "match" : "matches"}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-line py-2">
          <Tabs items={tabItems} value={tab} onValueChange={setTab} label="Instrument lists" className="min-w-0 flex-1 border-b-0" />
          {creating ? (
            <form
              className="flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (newName.trim()) createList.mutate(newName.trim());
              }}
            >
              <Input
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="List name"
                aria-label="Watchlist name"
                className="h-8 w-36 text-xs"
              />
              <Button size="sm" type="submit" disabled={createList.isPending || !newName.trim()}>
                Add
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCreating(false)}>
                Cancel
              </Button>
            </form>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setCreating(true)}>
              <Plus size={14} /> New watchlist
            </Button>
          )}
          {activeList && (
            <>
              <Button size="sm" variant="ghost" onClick={() => setManageOpen(true)}>
                <SlidersHorizontal size={14} /> Manage
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-ink-3 hover:text-loss"
                title={`Delete "${activeList.name}"`}
                aria-label={`Delete ${activeList.name}`}
                onClick={() => deleteList.mutate(activeList.id)}
                disabled={deleteList.isPending}
              >
                <Trash2 size={14} />
              </Button>
            </>
          )}
        </div>
        {activeList && (
          <WatchlistManager
            watchlist={activeList}
            open={manageOpen}
            onClose={() => setManageOpen(false)}
          />
        )}
        {watchlists.error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2 text-sm text-loss">
            Watchlists could not be loaded.
            <Button size="sm" variant="outline" onClick={() => void watchlists.refetch()}>Retry watchlists</Button>
          </div>
        )}
        {(createList.error || deleteList.error) && (
          <p role="alert" className="px-4 pt-3 text-sm text-loss">{(createList.error ?? deleteList.error)?.message}</p>
        )}

        <div className="flex flex-wrap items-center gap-2 py-3">
          <div className="relative w-full sm:ml-auto sm:w-64">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search symbol or name…"
              aria-label="Search instruments"
              className="pl-8"
            />
          </div>
          {TYPE_CHIPS.map((t) => {
            const active = types.includes(t);
            return (
              <button
                key={t}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  setTypes(active ? types.filter((x) => x !== t) : [...types, t])
                }
                className={clsx(
                  "rounded-sm border px-3 py-1.5 text-xs font-medium capitalize transition-colors",
                  focusRing,
                  active
                    ? "border-accent/30 bg-accent/10 text-accent"
                    : "border-line text-ink-2 hover:text-ink",
                )}
              >
                {t === "etf" ? "ETF" : t}
              </button>
            );
          })}
        </div>

        {summary.isFetching && !summary.isError && isTemporaryApiError(summary.failureReason) && (
          <p role="status" className="mx-4 mb-3 text-sm text-ink-2">
            The market data service is busy. Retrying automatically.
          </p>
        )}
        {summary.error && (
          <div role="alert" className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-loss/40 bg-loss/5 p-3 text-sm text-loss">
            {summary.data ? "Could not refresh prices. Showing the previous results." : "Market data could not be loaded."}
            <Button size="sm" variant="outline" onClick={() => void summary.refetch()}>Retry market data</Button>
          </div>
        )}
        {summary.isLoading && <div className="p-4" aria-label="Loading market data"><SkeletonRows rows={8} /></div>}

        {summary.data && !summary.error && items.length === 0 && (
          <EmptyState
            title={tab !== "all" && !qDebounced && !types.length ? "This watchlist is empty" : "No instruments match"}
            description={
              tab !== "all" && !qDebounced && !types.length
                ? "Star instruments from the All tab (or an instrument page) to add them here."
                : "Try a different search or clear the type filters."
            }
          />
        )}

        {summary.data && items.length > 0 && (
          <div className="border-t border-line" aria-busy={summary.isFetching}>
            <Table minWidth="780px" aria-label="Market instruments">
              <Thead className="bg-surface-2">
                <tr>
                  <Th aria-label="Watchlist" className="w-10 pl-3" />
                  {sortableTh("symbol", "Instrument")}
                  <Th>Type</Th>
                  {sortableTh("last_close", "Last close", true)}
                  {sortableTh("change_1d_pct", "1D", true)}
                  {sortableTh("change_5d_pct", "5D", true)}
                  {sortableTh("change_20d_pct", "20D", true)}
                  <Th>30-day trend</Th>
                  <Th numeric>As of</Th>
                </tr>
              </Thead>
              <Tbody>
                {items.map((r) => (
                  <Tr key={r.symbol}>
                    <Td className="w-10 pl-3">
                      <WatchlistStar
                        symbol={r.symbol}
                        watchlists={watchlists.data ?? []}
                        activeListId={tab !== "all" ? tab : null}
                        neutral
                      />
                    </Td>
                    <Td>
                      <Link href={`/instruments/${encodeURIComponent(r.symbol)}`} className={clsx("group block rounded-sm", focusRing)}>
                        <div className="font-semibold text-ink group-hover:text-accent">{r.symbol}</div>
                        <div className="text-xs text-ink-2">{r.display_name}</div>
                      </Link>
                    </Td>
                    <Td className="text-xs capitalize text-ink-3">{r.instrument_type === "etf" ? "ETF" : r.instrument_type}</Td>
                    <Td numeric className="font-semibold">{fmtNum(r.last_close)}</Td>
                    {[r.change_1d_pct, r.change_5d_pct, r.change_20d_pct].map((v, i) => (
                      <Td key={i} numeric><span className={polarity(v)}>{fmtPct(v)}</span></Td>
                    ))}
                    <Td><Sparkline points={r.sparkline} neutral /></Td>
                    <Td numeric className="text-xs text-ink-3">{r.last_date ?? "–"}</Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>
          </div>
        )}

        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-2 text-xs text-ink-2">
            <Button size="sm" variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>
              Prev
            </Button>
            <span className="tabular">
              {page + 1} / {pages}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={page + 1 >= pages}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
