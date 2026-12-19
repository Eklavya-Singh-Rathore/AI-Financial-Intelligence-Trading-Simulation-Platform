"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { ResearchStanceBadge, StatusChip } from "@/components/RunBits";
import { EmptyState, SkeletonRows } from "@/components/ui";
import { api } from "@/lib/api";

export default function AgentsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["runs"],
    queryFn: api.runs,
    refetchInterval: (q) =>
      q.state.data?.some((r) => r.status === "pending" || r.status === "running") ? 3000 : false,
  });

  return (
    <div className="space-y-5">
      <header className="page-heading">
        <div>
          <h1 className="page-title">Agent runs</h1>
          <p className="mt-2 text-sm text-ink-2">Review the evidence, debate, and conclusions behind each run.</p>
        </div>
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-accent underline underline-offset-4">
          Browse instruments <ArrowUpRight aria-hidden size={14} />
        </Link>
      </header>
      {error && <p className="text-sm text-loss">{String(error)}</p>}
      {isLoading && <SkeletonRows rows={4} />}
      {data && data.length === 0 && (
        <EmptyState
          title="No agent runs yet"
          description="Open an instrument and choose Analyze with agents to start a run."
        />
      )}
      <ul aria-label="Recent research runs" className="divide-y divide-line border-y border-line empty:border-0">
        {data?.map((run) => (
          <li key={run.id}>
            <Link
              href={`/agents/${run.id}`}
              className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-3 py-4 transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <div className="min-w-0">
                <span className="block truncate text-base font-semibold">{run.symbol}</span>
                <span className="text-xs text-ink-3">{new Date(run.created_at).toLocaleString()}</span>
              </div>
              <div className="flex shrink-0 items-center gap-4">
                {run.token_usage?.calls != null && (
                  <span className="tabular hidden text-xs text-ink-3 sm:inline">
                    {run.token_usage.calls} calls · {(run.token_usage.input_tokens ?? 0) + (run.token_usage.output_tokens ?? 0)} tok
                  </span>
                )}
                <StatusChip status={run.status} />
                <ResearchStanceBadge stance={run.final_decision?.stance} />
                <ArrowUpRight aria-hidden size={16} className="text-ink-3" />
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
