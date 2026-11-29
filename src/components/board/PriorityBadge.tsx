import { cn } from "@/lib/utils";
import type { Priority } from "./board-data";

type PriorityMeta = {
  label: string;
  badgeClass: string;
  dotClass: string;
  pickerActiveClass: string;
};

const PRIORITY_META: Record<Priority, PriorityMeta> = {
  low: {
    label: "LOW",
    badgeClass: "border-priority-low/40 bg-priority-low/15 text-priority-low",
    dotClass: "bg-priority-low",
    pickerActiveClass: "border-priority-low/40 bg-priority-low/15 text-priority-low",
  },
  medium: {
    label: "MED",
    badgeClass: "border-priority-medium/40 bg-priority-medium/15 text-priority-medium",
    dotClass: "bg-priority-medium",
    pickerActiveClass: "border-priority-medium/40 bg-priority-medium/15 text-priority-medium",
  },
  high: {
    label: "HIGH",
    badgeClass: "border-priority-high/40 bg-priority-high/15 text-priority-high",
    dotClass: "bg-priority-high",
    pickerActiveClass: "border-priority-high/40 bg-priority-high/15 text-priority-high",
  },
};

const PICKER_OPTIONS: ReadonlyArray<{
  value: Priority | null;
  label: string;
  dotClass?: string;
  activeClass: string;
}> = [
  {
    value: null,
    label: "None",
    activeClass: "border-primary/50 bg-primary/15 text-foreground",
  },
  {
    value: "low",
    label: "Low",
    dotClass: PRIORITY_META.low.dotClass,
    activeClass: PRIORITY_META.low.pickerActiveClass,
  },
  {
    value: "medium",
    label: "Med",
    dotClass: PRIORITY_META.medium.dotClass,
    activeClass: PRIORITY_META.medium.pickerActiveClass,
  },
  {
    value: "high",
    label: "High",
    dotClass: PRIORITY_META.high.dotClass,
    activeClass: PRIORITY_META.high.pickerActiveClass,
  },
];

/** Compact abyssal-terminal pill displaying a card's priority level. */
export function PriorityBadge({
  priority,
  className,
}: {
  priority?: Priority | null;
  className?: string;
}) {
  if (!priority) return null;
  const meta = PRIORITY_META[priority];

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase leading-none tracking-wider",
        meta.badgeClass,
        className,
      )}
    >
      <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", meta.dotClass)} />
      {meta.label}
    </span>
  );
}

/** Accessible segmented button group for selecting a card priority or None. */
export function PriorityPicker({
  value,
  onChange,
  compact,
}: {
  value: Priority | null;
  onChange: (value: Priority | null) => void;
  compact?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Priority"
      className={cn("flex flex-wrap items-center", compact ? "gap-1" : "gap-1.5")}
    >
      {PICKER_OPTIONS.map((opt) => {
        const selected = value === opt.value;
        return (
          <button
            key={opt.label}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(opt.value)}
            className={cn(
              "inline-flex items-center rounded-md border font-mono font-medium transition-colors",
              compact ? "gap-1 px-2 py-0.5 text-[11px]" : "gap-1.5 px-2.5 py-1 text-xs",
              selected
                ? opt.activeClass
                : "border-border/70 bg-input/30 text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
            )}
          >
            {opt.dotClass && (
              <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", opt.dotClass)} />
            )}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
