import clsx from "clsx";
import { ArrowUpRight } from "lucide-react";
import { fmtNum, fmtPct, polarity, type EarningsOut, type FilingLinks } from "@/lib/api";

const METRICS = [
  { id: "revenue", label: "Revenue", value: "revenue", yoy: "revenue_yoy_pct", qoq: "revenue_qoq_pct" },
  { id: "operating-margin", label: "Operating margin", value: "operating_margin_pct", yoy: "operating_margin_yoy_pp", qoq: "operating_margin_qoq_pp" },
  { id: "net-income", label: "Net income", value: "net_income", yoy: "net_income_yoy_pct", qoq: "net_income_qoq_pct" },
  { id: "eps", label: "Basic EPS", value: "eps", yoy: "eps_yoy_pct", qoq: "eps_qoq_pct" },
] as const;

type Metric = (typeof METRICS)[number];

function formatValue(metric: Metric, value: number | null | undefined, currency?: string | null) {
  if (value == null) return "–";
  if (metric.id === "operating-margin") return `${fmtNum(value)}%`;
  if (metric.id === "eps" || currency !== "INR") return fmtNum(value);
  return fmtNum(value / 1e7);
}

function formatChange(metric: Metric, value: number) {
  if (metric.id !== "operating-margin") return fmtPct(value);
  return `${value > 0 ? "+" : ""}${fmtNum(value)} pp`;
}

export function QuarterlyResults({ earnings, filings }: { earnings: EarningsOut; filings?: FilingLinks }) {
  const latest = earnings.latest ?? earnings.quarters[0];
  if (!latest) return <p className="text-sm text-ink-2">Quarterly results are unavailable for this instrument.</p>;
  const quarters = earnings.quarters.slice(0, 5);
  const priorPeriod = latest.prior_year_period ?? latest.previous_quarter_period;
  const prior = earnings.quarters.find((quarter) => quarter.period === priorPeriod);
  const basis = latest.prior_year_period ? "yoy" : "qoq";
  const filing = filings?.documents.find((document) => document.kind === "Quarterly results" && document.period === latest.period);
  const units = earnings.currency === "INR"
    ? "Revenue and net income in ₹ crore. Basic EPS in ₹ per share."
    : `Revenue, net income and basic EPS in ${earnings.currency ?? "reported currency units"}.`;

  return (
    <div className="space-y-4">
      <section aria-labelledby="quarterly-changes">
        <h3 id="quarterly-changes" className="font-semibold">What changed</h3>
        <p className="mt-1 text-xs text-ink-2">
          Quarter ended {latest.period}.
          {priorPeriod && ` Compared with ${priorPeriod}.`}
          {!latest.prior_year_period && " The provider has no matching quarter from the prior year."}
          {" "}{units}
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-y border-line py-3 sm:grid-cols-4">
          {METRICS.map((metric) => {
            const previousValue = prior?.[metric.value];
            const change = latest[metric[basis]];
            return (
              <div key={metric.id}>
                <dt className="text-xs text-ink-2">{metric.label}</dt>
                <dd className="mt-1 font-medium tabular">{formatValue(metric, latest[metric.value], earnings.currency)}</dd>
                {change != null ? (
                  <dd className={clsx("mt-0.5 text-xs tabular", polarity(change))}>
                    {formatChange(metric, change)} {basis === "yoy" ? "YoY" : "QoQ"}
                  </dd>
                ) : previousValue != null && latest[metric.value] != null ? (
                  <dd className="mt-0.5 text-xs text-ink-2 tabular">From {formatValue(metric, previousValue, earnings.currency)}</dd>
                ) : (
                  <dd className="mt-0.5 text-xs text-ink-3">Change unavailable</dd>
                )}
              </div>
            );
          })}
        </dl>
        {filing && (
          <a href={filing.url} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs underline underline-offset-4">
            {filing.title} <ArrowUpRight aria-hidden="true" size={12} />
          </a>
        )}
      </section>
      <div className="overflow-x-auto border-y border-line" tabIndex={0} role="region" aria-label="Quarterly financials table">
        <table className="w-full min-w-max text-sm">
          <thead className="bg-surface-2">
            <tr>
              <th scope="col" className="sticky left-0 bg-surface-2 px-3 py-2 text-left font-medium">Quarter ended</th>
              {quarters.map((q) => <th scope="col" key={q.period} className="px-3 py-2 text-right font-medium">{q.period}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {METRICS.map((metric) => (
              <tr key={metric.id}>
                <th scope="row" className="sticky left-0 bg-surface px-3 py-2 text-left font-medium">{metric.label}</th>
                {quarters.map((q) => {
                  const change = q[metric.yoy];
                  return (
                    <td key={q.period} className="px-3 py-2 text-right tabular">
                      {formatValue(metric, q[metric.value], earnings.currency)}
                      {change != null && (
                        <span className={clsx("block text-xs", polarity(change))}>{formatChange(metric, change)} YoY</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <th scope="row" className="sticky left-0 bg-surface px-3 py-2 text-left font-medium">Revenue QoQ</th>
              {quarters.map((q) => (
                <td key={q.period} className={clsx("px-3 py-2 text-right tabular", polarity(q.revenue_qoq_pct))}>{fmtPct(q.revenue_qoq_pct)}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
