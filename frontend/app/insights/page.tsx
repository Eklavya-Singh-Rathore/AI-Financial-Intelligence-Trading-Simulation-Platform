"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Skeleton, Stat, Table, Tbody, Td, Th, Tr } from "@/components/ui";
import { api, fmtNum } from "@/lib/api";

function seconds(value: number | null) {
  return value === null ? "–" : `${fmtNum(value, 1)} s`;
}

export default function InsightsPage() {
  const { data, error, isLoading } = useQuery({
    queryKey: ["evaluation"],
    queryFn: api.evaluationSummary,
    refetchInterval: (query) => {
      const counts = query.state.data?.agents.runs_by_status;
      return counts?.pending || counts?.running ? 3000 : false;
    },
  });
  const status = data?.agents.runs_by_status;
  const usage = data?.usage;

  return (
    <div className="space-y-6">
      <header className="page-heading">
        <div>
          <h1 className="page-title">Insights</h1>
          <p className="mt-2 text-sm text-ink-2">
            Status, timing, and model usage for your latest 200 research runs.
          </p>
        </div>
        <Link href="/agents" className="text-sm text-accent underline underline-offset-4">
          View agent runs
        </Link>
      </header>

      {isLoading && <Skeleton className="h-48" />}
      {error && <p role="alert" className="text-sm text-loss">Could not load insights. {error.message}</p>}
      {data && usage && (
        <>
          <div className="metric-strip">
            <Stat label="Completed" value={status?.completed ?? 0} />
            <Stat label="Failed" value={status?.failed ?? 0} />
            <Stat label="Queued or running" value={(status?.pending ?? 0) + (status?.running ?? 0)} />
            <Stat
              label="Analyst agreement"
              value={data.agents.stance_agreement_pct === null ? "–" : `${data.agents.stance_agreement_pct}%`}
              sub={`Technical vs. news in ${data.agents.stance_pairs_evaluated} runs`}
            />
          </div>

          {usage.runs_window === 0 && (
            <p className="text-sm text-ink-2">Start an analysis from an instrument page to see activity here.</p>
          )}

          <div className="grid gap-8 lg:grid-cols-2">
            <section aria-labelledby="pipeline-timing">
              <h2 className="workspace-section-title mb-4" id="pipeline-timing">Pipeline timing</h2>
                <dl className="divide-y divide-line border-y border-line text-sm">
                  <div className="flex justify-between gap-2 py-3">
                    <dt>Average run time</dt>
                    <dd className="tabular">{seconds(usage.avg_run_seconds)}</dd>
                  </div>
                  <div className="flex justify-between gap-2 py-3">
                    <dt>Average agent step latency</dt>
                    <dd className="tabular">{seconds(
                      usage.avg_message_latency_ms === null ? null : usage.avg_message_latency_ms / 1000,
                    )}</dd>
                  </div>
                </dl>
            </section>
            <section aria-labelledby="model-usage">
              <h2 className="workspace-section-title mb-4" id="model-usage">Model usage</h2>
              <Table className="border-y border-line" aria-labelledby="model-usage">
                <Tbody>
                  {[
                    ["Model calls", fmtNum(usage.llm_calls, 0)],
                    ["Input tokens", fmtNum(usage.input_tokens, 0)],
                    ["Output tokens", fmtNum(usage.output_tokens, 0)],
                    ["Estimated cost (USD)", `$${usage.est_cost_usd.toFixed(4)}`],
                  ].map(([label, value]) => (
                    <Tr key={label}>
                      <Th scope="row" className="py-3 pl-0 text-left text-ink">{label}</Th>
                      <Td numeric className="pr-0">{value}</Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
