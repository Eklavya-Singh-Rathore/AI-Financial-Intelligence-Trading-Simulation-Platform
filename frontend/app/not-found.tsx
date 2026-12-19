import Link from "next/link";

export default function NotFound() {
  return (
    <section className="mx-auto max-w-[88rem] px-5 py-14 sm:px-8">
      <div className="max-w-xl border-y border-line py-8">
        <h1 className="page-title">Page not found</h1>
        <p className="mt-3 text-sm text-ink-2">This address doesn’t point to a FinIntel page.</p>
        <Link href="/" className="mt-5 inline-block text-sm font-medium text-accent underline underline-offset-4">
          Return to the dashboard
        </Link>
      </div>
    </section>
  );
}
