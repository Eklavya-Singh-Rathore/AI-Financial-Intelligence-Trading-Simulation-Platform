"use client";

// Route-level error fallback: any uncaught render error in a page shows this
// recoverable card (inside the app shell) instead of Next.js's blank
// "Application error" screen.
import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("route render failed:", error);
  }, [error]);

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div className="w-full max-w-xl border-y border-line py-8">
        <AlertTriangle aria-hidden className="mb-3 text-warn" size={18} />
        <h1 className="page-title">This page couldn’t load</h1>
        <p className="mt-1 text-sm text-ink-2">
          Try loading the page again or return to the dashboard.
        </p>
        {error.digest && (
          <p className="mt-1 text-[11px] text-ink-3 tabular">ref: {error.digest}</p>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={reset}>
            Try again
          </Button>
          <Link
            href="/"
            className="rounded-md border border-line px-3 py-1.5 text-sm text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
          >
            Go to dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
