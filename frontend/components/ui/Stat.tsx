import { type ReactNode } from "react";
import { fmtPct, polarity } from "@/lib/api";
import { cn } from "@/lib/ui";

type Props = {
  label: string;
  value: ReactNode;
  /** Signed % delta rendered with gain/loss color, if provided. */
  deltaPct?: number | null;
  /** Free-form sub-line under the value. */
  sub?: ReactNode;
  /** Optional visual (e.g. a <Sparkline/>) shown under the value. */
  chart?: ReactNode;
  className?: string;
};

/** Labelled metric tile. Value uses the tabular (mono) numeric face. */
export function Stat({ label, value, deltaPct, sub, chart, className }: Props) {
  const hasDelta = deltaPct !== undefined && deltaPct !== null;
  return (
    <div className={cn("min-w-0 px-3 py-3 sm:px-5 sm:py-4", className)}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-xs font-medium text-ink-2">{label}</span>
        {hasDelta && (
          <span className={cn("tabular shrink-0 text-xs font-medium", polarity(deltaPct))}>
            {fmtPct(deltaPct)}
          </span>
        )}
      </div>
      <div className="tabular mt-2 wrap-anywhere text-base font-medium text-ink sm:text-lg">{value}</div>
      {sub !== undefined && sub !== null && <div className="mt-0.5 text-[11px] text-ink-3">{sub}</div>}
      {chart && <div className="mt-2">{chart}</div>}
    </div>
  );
}
