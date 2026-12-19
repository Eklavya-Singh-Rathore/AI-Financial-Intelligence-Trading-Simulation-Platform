// Shared lightweight-charts helpers (Phase 6). Used by TradingChart and the
// chart components so theming and time mapping stay consistent.
import type { UTCTimestamp } from "lightweight-charts";

export type ChartColors = ReturnType<typeof chartColors>;

/** Read the same palette as the surrounding workspace and chart controls. */
export function chartColors(element: Element) {
  const styles = getComputedStyle(element);
  const color = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
  return {
    gain: color("--chart-gain", "#547459"),
    loss: color("--loss", "#9a4638"),
    accent: color("--accent", "#35533e"),
    ink3: color("--ink-3", "#62695d"),
    border: color("--border", "#d9d5c8"),
    surface: color("--surface", "#fbfaf6"),
  };
}

/** Bar time string → chart UTCTimestamp (seconds).
 *  Accepts a date ("2026-07-17" → midnight UTC) or an intraday datetime
 *  ("2026-07-20T09:15:00"); a naive datetime is treated as UTC so the exchange
 *  wall-clock (IST session times) renders as-is. Offset-bearing ISO is used
 *  verbatim. (Phase 6.5) */
export function toTime(t: string): UTCTimestamp {
  const iso =
    t.length <= 10
      ? `${t}T00:00:00Z`
      : /[zZ]|[+-]\d\d:?\d\d$/.test(t)
        ? t
        : `${t}Z`;
  return (new Date(iso).getTime() / 1000) as UTCTimestamp;
}

/** 8-digit hex from a 6-digit hex + 0–255 alpha (chart series need rgba-ish). */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.max(0, Math.min(255, Math.round(alpha)))
    .toString(16)
    .padStart(2, "0");
  return `${hex}${a}`;
}
