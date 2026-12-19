"use client";

import { Badge } from "@/components/ui";
import { type Tone } from "@/lib/ui";

const STATUS_TONE: Record<string, Tone> = {
  completed: "gain",
  failed: "loss",
  running: "accent",
  pending: "accent",
};

export function StatusChip({ status }: { status: string }) {
  return <Badge tone={STATUS_TONE[status] ?? "neutral"}>{status}</Badge>;
}

const STANCE_TONE: Record<string, Tone> = {
  bullish: "gain",
  bearish: "loss",
  neutral: "neutral",
};

export function ResearchStanceBadge({ stance }: { stance?: string }) {
  if (!stance) return null;
  return <Badge tone={STANCE_TONE[stance] ?? "neutral"}>{stance}</Badge>;
}
