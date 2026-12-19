"use client";

import { useState } from "react";
import { Pause, Play } from "lucide-react";
import { fmtNum, fmtPct, polarity, type InstrumentSummary } from "@/lib/api";
import styles from "./MarketRibbon.module.css";

const benchmarks = [
  { name: "Nifty 50", symbols: ["NIFTY50", "NSEI"] },
  { name: "Sensex", symbols: ["SENSEX", "BSESN"] },
  { name: "Nifty Bank", symbols: ["NIFTYBANK", "BANKNIFTY", "NSEBANK"] },
];

export function MarketRibbon({ indices, loading }: {
  indices: InstrumentSummary[];
  loading: boolean;
}) {
  const [paused, setPaused] = useState(false);
  const quotes = benchmarks.map(({ name, symbols }) => ({
    name,
    quote: indices.find((index) => symbols.includes(index.symbol)),
  }));

  return (
    <section aria-label="Benchmark indices" className={styles.ribbon}>
      <div className={styles.viewport} tabIndex={0}>
        <div className={styles.track} data-paused={paused}>
          {[false, true].map((copy) => (
            <ul key={String(copy)} aria-hidden={copy || undefined} className={styles.quotes}>
              {quotes.map(({ name, quote }) => (
                <li key={name} className={styles.quote} title={quote?.last_date ? `Daily close · ${quote.last_date}` : undefined}>
                  <span className="font-medium text-ink">{name}</span>
                  {quote?.last_close != null ? (
                    <>
                      <span className="tabular font-medium text-ink">{fmtNum(quote.last_close)}</span>
                      <span className={`tabular ${polarity(quote.change_1d_pct)}`}>
                        {fmtPct(quote.change_1d_pct)}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-ink-2">{loading ? "Loading…" : "Quote unavailable"}</span>
                  )}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
      <button
        type="button"
        aria-label={paused ? "Play market ribbon" : "Pause market ribbon"}
        title={paused ? "Play market ribbon" : "Pause market ribbon"}
        className={styles.control}
        onClick={() => setPaused((value) => !value)}
      >
        {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
      </button>
    </section>
  );
}
