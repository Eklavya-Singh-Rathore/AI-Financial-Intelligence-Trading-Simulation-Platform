import { cn } from "@/lib/ui";

export type TabItem = { value: string; label: string; count?: number };

type Props = {
  items: TabItem[];
  value: string;
  onValueChange: (value: string) => void;
  label?: string;
  className?: string;
};

/** Underline tab strip. Horizontal-scrolls when it overflows (many watchlists). */
export function Tabs({ items, value, onValueChange, label, className }: Props) {
  return (
    <div className={cn("flex gap-1 overflow-x-auto border-b border-line", className)} role="tablist" aria-label={label}>
      {items.map((it, index) => {
        const active = it.value === value;
        return (
          <button
            key={it.value}
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onValueChange(it.value)}
            onKeyDown={(event) => {
              const last = items.length - 1;
              let next = index;
              switch (event.key) {
                case "ArrowLeft": next = index === 0 ? last : index - 1; break;
                case "ArrowRight": next = index === last ? 0 : index + 1; break;
                case "Home": next = 0; break;
                case "End": next = last; break;
                default: return;
              }
              event.preventDefault();
              onValueChange(items[next].value);
              event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
            }}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "border-accent text-accent"
                : "border-transparent text-ink-2 hover:text-ink",
            )}
          >
            {it.label}
            {it.count !== undefined && (
              <span className="tabular ml-1.5 text-xs text-ink-3">{it.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
