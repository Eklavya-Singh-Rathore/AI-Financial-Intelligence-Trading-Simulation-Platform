"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect } from "react";
import { ResearchStanceBadge, StatusChip } from "@/components/RunBits";
import { Badge, Skeleton } from "@/components/ui";
import { api, fmtNum, fmtPct } from "@/lib/api";
import { type Tone } from "@/lib/ui";

const AGENT_LABELS: Record<string, string> = {
  technical_analyst: "Technical Analyst",
  news_analyst: "News Analyst",
  bull_researcher: "Bull Researcher",
  bear_researcher: "Bear Researcher",
  risk_manager: "Risk Manager",
  research_synthesizer: "Research Synthesis",
};

function StanceChip({ label, stance }: { label: string; stance?: string }) {
  if (!stance) return null;
  const tone: Tone = stance === "bullish" ? "gain" : stance === "bearish" ? "loss" : "neutral";
  return (
    <Badge tone={tone}>
      {label}: {stance}
    </Badge>
  );
}

function ExplanationPanel({ runId, conclusion }: { runId: string; conclusion?: string }) {
  const q = useQuery({
    queryKey: ["explanation", runId],
    queryFn: () => api.runExplanation(runId),
    staleTime: 60_000,
  });
  const ex = q.data;
  if (q.isLoading) return <Skeleton className="h-40" />;
  if (!ex) return <p role="status" className="text-sm text-ink-2">Research evidence is unavailable.</p>;

  const indicators = Object.entries(ex.indicators).filter(([, v]) => v !== null).slice(0, 8);
  const rationale = ex.why.filter((note) => note !== conclusion);
  const quarter = ex.quarterly_results;
  return (
    <section className="border-t border-line pt-5" aria-labelledby="research-evidence">
      <header className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="research-evidence" className="workspace-section-title">Research evidence</h2>
        {ex.as_of && <span className="text-[11px] text-ink-3">inputs as of {ex.as_of}</span>}
      </header>
      <div>
        {rationale.length > 0 && (
          <ul className="mb-3 list-disc space-y-1 pl-4 text-sm leading-relaxed text-ink-2">
            {rationale.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        )}

        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <StanceChip label="technical" stance={ex.technical.stance} />
          <StanceChip label="news" stance={ex.news.stance} />
          {typeof ex.news.sentiment_score === "number" && (
            <Badge tone="neutral" className="tabular">
              sentiment {ex.news.sentiment_score.toFixed(2)}
            </Badge>
          )}
        </div>

        <div className="grid gap-3 text-xs sm:grid-cols-2">
          {indicators.length > 0 && (
            <div>
              <div className="mb-1 font-medium text-ink-2">Indicators at the time of analysis</div>
              <div className="flex flex-wrap gap-1.5">
                {indicators.map(([k, v]) => (
                  <span key={k} className="rounded bg-surface-2 px-1.5 py-0.5 tabular text-ink-2">
                    {k} {fmtNum(v)}
                  </span>
                ))}
              </div>
            </div>
          )}
          {ex.risk.concerns.length > 0 && (
            <div>
              <div className="mb-1 font-medium text-ink-2">Risk concerns</div>
              <ul className="list-disc space-y-0.5 pl-4 text-ink-2">
                {ex.risk.concerns.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {quarter && (
          <div className="mt-4 border-y border-line py-3 text-xs">
            <h3 className="font-medium">Quarterly statements used</h3>
            <p className="mt-1 text-ink-2 tabular">
              Quarter ended {quarter.period}
              {quarter.revenue_yoy_pct != null && ` · Revenue ${fmtPct(quarter.revenue_yoy_pct)} YoY`}
              {quarter.net_income_yoy_pct != null && ` · Net income ${fmtPct(quarter.net_income_yoy_pct)} YoY`}
            </p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              <Link href={`/instruments/${encodeURIComponent(ex.symbol)}#quarterly-earnings`} className="underline underline-offset-4">
                Quarterly financials
              </Link>
              {ex.related_filing && (
                <a href={ex.related_filing.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                  {ex.related_filing.title}
                </a>
              )}
            </div>
          </div>
        )}

        {ex.news.headlines.length > 0 && (
          <div className="mt-3 text-xs">
            <div className="mb-1 font-medium text-ink-2">Headlines considered</div>
            <ul className="space-y-0.5 text-ink-3">
              {ex.news.headlines.slice(0, 5).map((h, i) => (
                <li key={i} className="wrap-anywhere">{h}</li>
              ))}
            </ul>
          </div>
        )}

        {!ex.has_snapshot && (
          <p className="mt-3 text-[11px] text-ink-3">
            This analysis was saved before input snapshots were available.
          </p>
        )}
      </div>
    </section>
  );
}

export default function RunPage() {
  const { runId } = useParams<{ runId: string }>();
  const qc = useQueryClient();
  const live = (s?: string) => s === "pending" || s === "running";
  const recent = useQuery({ queryKey: ["runs"], queryFn: api.runs });

  const run = useQuery({
    queryKey: ["run", runId],
    queryFn: () => api.run(runId),
    refetchInterval: (q) => (live(q.state.data?.status) ? 2500 : false),
  });
  const messages = useQuery({
    queryKey: ["runMessages", runId],
    queryFn: () => api.runMessages(runId),
    refetchInterval: () => (live(run.data?.status) ? 2500 : false),
  });
  const status = run.data?.status;
  useEffect(() => {
    if (status === "completed" || status === "failed") {
      void qc.invalidateQueries({ queryKey: ["runMessages", runId] });
      void qc.invalidateQueries({ queryKey: ["runs"] });
    }
  }, [qc, runId, status]);

  return (
    <div className="space-y-5">
      <Link href="/agents" className="inline-flex items-center gap-2 text-sm text-ink-2 hover:text-ink hover:underline">
        <ArrowLeft size={14} aria-hidden="true" /> Agent runs
      </Link>
      <div className="grid min-w-0 items-start gap-x-8 gap-y-7 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="min-w-0 space-y-6">
          <header className="page-heading">
            <div>
              <h1 className="page-title">{run.data?.symbol ?? "Research run"}</h1>
              {run.data && <p className="mt-2 text-xs text-ink-3">{new Date(run.data.created_at).toLocaleString()}</p>}
            </div>
            {status && <StatusChip status={status} />}
          </header>
          {run.data?.error && (
            <div className="rounded-md border border-loss/40 bg-loss/5 p-3 text-sm text-loss">{run.data.error}</div>
          )}
          {run.error && <p role="alert" className="text-sm text-loss">Could not load this run. {run.error.message}</p>}

          {run.data?.final_decision?.summary && (
            <section aria-labelledby="research-conclusion">
              <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 id="research-conclusion" className="workspace-section-title">Research conclusion</h2>
                <ResearchStanceBadge stance={run.data.final_decision.stance} />
              </header>
              <p className="max-w-[65ch] text-lg leading-relaxed text-ink">{run.data.final_decision.summary}</p>
              <Link href={`/instruments/${encodeURIComponent(run.data.symbol)}`} className="mt-3 inline-flex items-center gap-1 text-sm text-ink-2 underline underline-offset-4">
                View chart and company research <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            </section>
          )}

          {status === "completed" && (
            <ExplanationPanel runId={runId} conclusion={run.data?.final_decision?.summary} />
          )}

          <section aria-labelledby="agent-transcript" className="border-t border-line pt-5">
            <h2 id="agent-transcript" className="workspace-section-title mb-3">Agent transcript</h2>
            {messages.error && <p role="alert" className="py-4 text-sm text-loss">Could not load the transcript.</p>}
            {messages.data?.map((m) => (
              <details key={m.seq} className="group border-b border-line first-of-type:border-t">
                <summary className="flex cursor-pointer list-none items-center gap-3 py-3 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
                  <ChevronDown size={15} aria-hidden="true" className="shrink-0 text-ink-3 group-open:rotate-180" />
                  <span className="min-w-0 flex-1 text-sm font-medium">{AGENT_LABELS[m.agent_name] ?? m.agent_name}</span>
                  <span className="tabular shrink-0 text-xs text-ink-3">
                    Step {m.seq}{m.latency_ms != null ? ` · ${(m.latency_ms / 1000).toFixed(1)}s` : ""}
                  </span>
                </summary>
                <p className="max-w-[72ch] whitespace-pre-wrap wrap-anywhere pb-4 pl-7 text-sm leading-relaxed text-ink-2">{m.content}</p>
              </details>
            ))}
            {live(run.data?.status) && (
              <p role="status" className="border-b border-line py-3 text-sm text-ink-2">
                {status === "pending" ? "Waiting to start…" : "Analysis in progress…"}
              </p>
            )}
          </section>
        </div>
        <aside aria-label="Recent runs" className="border-t border-line lg:mt-1 lg:border-t-0 lg:border-l lg:pl-5">
          <h2 className="py-3 text-sm font-semibold">Recent runs</h2>
          <ul className="divide-y divide-line border-y border-line">
            {recent.data?.slice(0, 6).map((entry) => (
              <li key={entry.id}>
                <Link href={`/agents/${entry.id}`} aria-current={entry.id === runId ? "page" : undefined}
                  className="flex flex-wrap items-center justify-between gap-2 px-2 py-2.5 text-sm hover:bg-surface-2 aria-[current=page]:bg-surface-2">
                  <span>{entry.symbol}</span><StatusChip status={entry.status} />
                </Link>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
