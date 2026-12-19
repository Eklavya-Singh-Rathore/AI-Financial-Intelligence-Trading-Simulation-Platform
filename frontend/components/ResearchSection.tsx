"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { type ReactNode, useEffect, useId, useState } from "react";
import clsx from "clsx";
import { PeerComparison } from "@/components/PeerComparison";
import { QuarterlyResults } from "@/components/QuarterlyResults";
import { api, fmtNum } from "@/lib/api";

const STATEMENTS = [
  { key: "income", label: "Income" },
  { key: "balance", label: "Balance sheet" },
  { key: "cashflow", label: "Cash flow" },
] as const;

const SECTIONS = ["Overview", "Financials", "Earnings", "Peers", "Filings"] as const;
const EARNINGS_ANCHOR = "quarterly-earnings";
const DESCRIPTION_PREVIEW_LENGTH = 320;

function previewDescription(description: string) {
  if (description.length <= DESCRIPTION_PREVIEW_LENGTH) return description;

  let preview = "";
  const sentences = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("en", { granularity: "sentence" }).segment(description)
    : [];
  for (const { segment } of sentences) {
    if (preview.length + segment.length > DESCRIPTION_PREVIEW_LENGTH) break;
    preview += segment;
  }
  if (preview) return preview.trimEnd();

  const opening = description.slice(0, DESCRIPTION_PREVIEW_LENGTH);
  return `${opening.replace(/\s+\S*$/, "")}…`;
}

function CompanyDescription({ description }: { description: string }) {
  const [expanded, setExpanded] = useState(false);
  const descriptionId = useId();
  const preview = previewDescription(description);
  const canExpand = preview !== description;

  return (
    <div className="min-w-0">
      <h4 className="mb-2 text-sm font-medium text-ink">About the company</h4>
      <p id={descriptionId} className="max-w-prose whitespace-pre-line text-sm leading-relaxed wrap-anywhere text-ink-2">
        {expanded ? description : preview}
      </p>
      {canExpand && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={descriptionId}
          onClick={() => setExpanded((value) => !value)}
          className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-ink"
        >
          {expanded ? "Show less" : "Read full description"}
          <ChevronDown size={14} aria-hidden="true" className={expanded ? "rotate-180" : undefined} />
        </button>
      )}
    </div>
  );
}

function FilingLink({ url, children }: { url: string; children: ReactNode }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-baseline gap-1 text-sm underline underline-offset-4">
      {children} <ArrowUpRight aria-hidden="true" size={12} className="shrink-0" />
    </a>
  );
}

function fmtCompact(v: number | null): string {
  if (v == null) return "–";
  const abs = Math.abs(v);
  if (abs >= 1e12) return `${(v / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (abs >= 1e7) return `${(v / 1e7).toFixed(2)}Cr`;
  if (abs >= 1e5) return `${(v / 1e5).toFixed(2)}L`;
  return fmtNum(v);
}

export function ResearchSection({ symbol, action }: { symbol: string; action?: ReactNode }) {
  const [section, setSection] = useState<(typeof SECTIONS)[number]>("Overview");
  const [statement, setStatement] = useState<(typeof STATEMENTS)[number]["key"]>("income");
  const [period, setPeriod] = useState<"annual" | "quarterly">("annual");
  useEffect(() => {
    const showLinkedSection = () => {
      if (window.location.hash === `#${EARNINGS_ANCHOR}`) setSection("Earnings");
    };
    showLinkedSection();
    window.addEventListener("hashchange", showLinkedSection);
    return () => window.removeEventListener("hashchange", showLinkedSection);
  }, [symbol]);
  const statementPeriod = statement === "income" ? period : "annual";
  const profile = useQuery({
    queryKey: ["profile", symbol],
    queryFn: () => api.profile(symbol),
    staleTime: 5 * 60_000,
  });
  const financials = useQuery({
    queryKey: ["financials", symbol, statementPeriod, statement],
    queryFn: () => api.financials(symbol, statementPeriod, statement),
    enabled: section === "Financials",
    staleTime: 5 * 60_000,
  });
  const earnings = useQuery({
    queryKey: ["earnings", symbol],
    queryFn: () => api.earnings(symbol),
    enabled: section === "Earnings",
    staleTime: 5 * 60_000,
  });
  const filings = useQuery({
    queryKey: ["filings", symbol],
    queryFn: () => api.filings(symbol),
    enabled: section === "Filings" || section === "Earnings",
    staleTime: 5 * 60_000,
  });

  const p = profile.data?.profile ?? {};
  const companyName = typeof p.longName === "string" ? p.longName : symbol;
  const description = typeof p.longBusinessSummary === "string" ? p.longBusinessSummary.trim() : "";
  const facts: [string, string][] = [];
  if (p.sector) facts.push(["Sector", String(p.sector)]);
  if (p.industry) facts.push(["Industry", String(p.industry)]);
  if (typeof p.marketCap === "number") facts.push(["Market cap", "₹" + fmtCompact(p.marketCap)]);
  if (typeof p.trailingPE === "number") facts.push(["P/E (TTM)", p.trailingPE.toFixed(1)]);
  if (typeof p.priceToBook === "number") facts.push(["P/B", p.priceToBook.toFixed(1)]);
  if (typeof p.dividendYield === "number") facts.push(["Dividend yield", p.dividendYield.toFixed(2) + "%"]);
  if (typeof p.beta === "number") facts.push(["Beta", p.beta.toFixed(2)]);
  if (typeof p.fullTimeEmployees === "number") facts.push(["Employees", fmtNum(p.fullTimeEmployees, 0)]);

  const periods = financials.data?.data?.periods ?? [];
  const rows = financials.data?.data?.rows ?? {};
  const statementCurrency = financials.data?.currency;
  const sectionQuery = { Overview: profile, Financials: financials, Earnings: earnings, Peers: undefined, Filings: filings }[section];
  const sourcedData = section === "Overview" ? profile.data : section === "Financials" ? financials.data : section === "Earnings" ? earnings.data : undefined;

  function changeSection(next: (typeof SECTIONS)[number]) {
    if (next !== "Earnings" && window.location.hash === `#${EARNINGS_ANCHOR}`) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    setSection(next);
  }

  return (
    <section className="min-w-0 border-t border-line pt-5" aria-labelledby="company-research">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="company-research" className="workspace-section-title">Company research</h2>
        {action}
      </header>
      <div role="group" aria-label="Research view" className="mt-3 flex flex-wrap gap-5 border-b border-line">
        {SECTIONS.map((name) => (
          <button key={name} type="button" id={name === "Earnings" ? EARNINGS_ANCHOR : undefined}
            aria-pressed={section === name} onClick={() => changeSection(name)}
            className={clsx("scroll-mt-20 border-b-2 py-2.5 text-sm", section === name ? "border-ink font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink")}>
            {name}
          </button>
        ))}
      </div>
      <div className="pt-4">
        {sectionQuery?.isLoading && <p className="text-sm text-ink-2">Loading {section.toLowerCase()}…</p>}
        {sectionQuery?.error && <p role="alert" className="text-sm text-loss">Could not load {section.toLowerCase()}. {sectionQuery.error.message}</p>}
        {section === "Overview" && profile.data && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-medium">{companyName}</h3>
              {typeof p.website === "string" && /^https?:\/\//i.test(p.website) && (
                <a href={p.website} target="_blank" rel="noreferrer" className="text-sm underline underline-offset-4">Company website</a>
              )}
            </div>
            {(description || facts.length > 0) && (
              <div className={clsx(
                "grid gap-x-10 gap-y-4 border-y border-line py-4",
                description && facts.length > 0 && "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
              )}>
                {description && <CompanyDescription description={description} />}
                {facts.length > 0 && (
                  <dl aria-label="Company facts" className="grid grid-cols-2 content-start gap-x-4 gap-y-3 text-sm">
                    {facts.map(([label, value]) => (
                      <div key={label} className="min-w-0">
                        <dt className="text-xs text-ink-3">{label}</dt>
                        <dd className="mt-1 font-medium wrap-anywhere">{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )}
            {!facts.length && !description && <p className="text-sm text-ink-2">Company profile details are unavailable.</p>}
          </div>
        )}

        {section === "Financials" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {STATEMENTS.map(({ key, label }) => (
                <button key={key} type="button" aria-pressed={statement === key} onClick={() => setStatement(key)}
                  className={clsx("rounded-sm border px-2.5 py-1.5 text-xs", statement === key ? "border-ink text-ink" : "border-line text-ink-2 hover:text-ink")}>{label}</button>
              ))}
              {statement === "income" && (
                <select aria-label="Statement period" value={period}
                  onChange={(e) => setPeriod(e.target.value as "annual" | "quarterly")}
                  className="rounded-sm border border-line bg-surface px-2 py-1.5 text-xs">
                  <option value="annual">Annual</option>
                  <option value="quarterly">Quarterly</option>
                </select>
              )}
            </div>
            {financials.data && periods.length === 0 && <p className="text-sm text-ink-2">Statement data is unavailable for this instrument.</p>}
            {periods.length > 0 && statementCurrency && (
              <p className="text-xs text-ink-2">
                {statementCurrency === "INR" ? "Amounts in ₹ crore" : `Amounts in ${statementCurrency}`}
                {statement === "income" ? ", except basic EPS (per share)." : "."}
              </p>
            )}
            {periods.length > 0 && (
              <div tabIndex={0} role="region" aria-label="Financial statements table" className="overflow-x-auto border-y border-line">
                <table aria-label="Financial statement" className="w-full min-w-max border-collapse text-sm">
                  <thead className="bg-surface-2">
                    <tr>
                      <th scope="col" className="sticky left-0 bg-surface-2 px-3 py-2 text-left">Line item</th>
                      {periods.map((per) => <th scope="col" key={per} className="px-3 py-2 text-right font-medium">{per}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {Object.entries(rows).map(([name, values]) => (
                      <tr key={name}>
                        <th scope="row" className="sticky left-0 bg-surface px-3 py-2 text-left font-medium">{name}</th>
                        {periods.map((per, index) => {
                          const value = values?.[index];
                          return (
                            <td key={per} className="tabular px-3 py-2 text-right">
                              {value == null ? "–" : fmtNum(statementCurrency === "INR" && name !== "Basic EPS" ? value / 1e7 : value)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {section === "Earnings" && earnings.data && <QuarterlyResults earnings={earnings.data} filings={filings.data} />}
        {section === "Peers" && <PeerComparison symbol={symbol} />}
        {section === "Filings" && filings.data && (
          <div className="space-y-3">
            <h3 className="font-semibold">Company and exchange filings</h3>
            {filings.data.documents.length ? (
              <ul className="divide-y divide-line border-y border-line">
                {filings.data.documents.map((document) => (
                  <li key={document.url} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2.5">
                    <FilingLink url={document.url}>{document.title}</FilingLink>
                    <span className="text-xs text-ink-2">{document.kind} · {document.period}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-2">Individual document links are unavailable for this instrument.</p>}
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {filings.data.investor_reports && <FilingLink url={filings.data.investor_reports}>Investor relations archive</FilingLink>}
              {filings.data.exchange_reports && <FilingLink url={filings.data.exchange_reports}>Find {symbol} filings on NSE</FilingLink>}
            </div>
          </div>
        )}
        {sourcedData?.source && (
          <p className="mt-3 text-xs text-ink-3" title={sourcedData.fetched_at ?? undefined}>Source: {sourcedData.source}</p>
        )}
      </div>
    </section>
  );
}
