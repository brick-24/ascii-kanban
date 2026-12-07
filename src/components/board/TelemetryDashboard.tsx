import { useMemo } from "react";
import { Activity } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Pie, PieChart, XAxis, YAxis } from "recharts";
import type { BoardProgress } from "./board-data";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";

export type TelemetryDashboardProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  boardTitle: string;
  progress: BoardProgress;
};

const DONE_REMAINING_CONFIG = {
  done: { label: "Done", color: "var(--chart-1)" },
  remaining: { label: "Remaining", color: "var(--chart-3)" },
} satisfies ChartConfig;

const PRIORITY_CHART_CONFIG = {
  count: { label: "Cards" },
  high: { label: "High", color: "var(--priority-high)" },
  medium: { label: "Medium", color: "var(--priority-medium)" },
  low: { label: "Low", color: "var(--priority-low)" },
  none: { label: "None", color: "var(--chart-3)" },
} satisfies ChartConfig;

const LABEL_CHART_CONFIG = {
  count: { label: "Cards" },
  purple: { label: "Purple", color: "var(--label-purple)" },
  cyan: { label: "Cyan", color: "var(--label-cyan)" },
  emerald: { label: "Emerald", color: "var(--label-emerald)" },
  amber: { label: "Amber", color: "var(--label-amber)" },
  rose: { label: "Rose", color: "var(--label-rose)" },
  blue: { label: "Blue", color: "var(--label-blue)" },
  none: { label: "None", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

/** Modal telemetry dashboard summarizing board completion, column workload, priorities, and labels. */
export function TelemetryDashboard({
  open,
  onOpenChange,
  boardTitle,
  progress,
}: TelemetryDashboardProps) {
  const donePieData = useMemo(
    () => [
      { status: "done", count: progress.doneCards, fill: "var(--color-done)" },
      { status: "remaining", count: progress.remainingCards, fill: "var(--color-remaining)" },
    ],
    [progress.doneCards, progress.remainingCards],
  );

  const priorityData = useMemo(
    () =>
      progress.byPriority.map((item) => ({
        priority: item.priority,
        label: item.label,
        count: item.total,
        fill: `var(--color-${item.priority})`,
      })),
    [progress.byPriority],
  );

  const labelData = useMemo(
    () =>
      progress.byLabel.map((item) => ({
        color: item.color,
        label: item.label,
        count: item.total,
        fill: `var(--color-${item.color})`,
      })),
    [progress.byLabel],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="board-scroll glass max-h-[88vh] overflow-y-auto border-border text-foreground sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Activity className="h-4 w-4 text-primary" />
            <span>{boardTitle} — Telemetry</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Live progress, column workload, priority mix, and label distribution across all cards.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-card/50 p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Completion
              </p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-foreground">
                {progress.doneCards}/{progress.totalCards} · {progress.completionPercent}%
              </p>
              <Progress
                value={progress.completionPercent}
                aria-label="Overall board completion"
                className="mt-2 h-2"
              />
            </div>

            <div className="rounded-xl border border-border bg-card/50 p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Done cards
              </p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-primary">
                {progress.doneCards}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card/50 p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Remaining cards
              </p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-foreground">
                {progress.remainingCards}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card/50 p-3">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Columns</p>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-foreground">
                {progress.byList.length}
              </p>
              {!progress.hasDoneList && progress.doneCards === 0 && (
                <p className="mt-0.5 text-[11px] text-muted-foreground">No Done column</p>
              )}
            </div>
          </div>

          {(progress.subtasks !== null || progress.dueDates !== null) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {progress.subtasks !== null && (
                <div className="rounded-xl border border-border bg-card/50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      Subtasks
                    </p>
                    <span className="font-mono text-xs font-medium tabular-nums text-foreground">
                      {progress.subtasks.done}/{progress.subtasks.total} ·{" "}
                      {progress.subtasks.completionPercent}%
                    </span>
                  </div>
                  <Progress
                    value={progress.subtasks.completionPercent}
                    aria-label="Subtask completion"
                    className="mt-2 h-1.5"
                  />
                </div>
              )}

              {progress.dueDates !== null && (
                <div className="rounded-xl border border-border bg-card/50 p-3">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    Due dates
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs tabular-nums">
                    <span className="text-foreground">
                      With due date:{" "}
                      <strong className="font-semibold">{progress.dueDates.withDueDate}</strong>
                    </span>
                    <span
                      className={
                        progress.dueDates.overdue > 0
                          ? "text-priority-high"
                          : "text-muted-foreground"
                      }
                    >
                      Overdue:{" "}
                      <strong className="font-semibold">{progress.dueDates.overdue}</strong>
                    </span>
                    <span
                      className={
                        progress.dueDates.dueSoon > 0
                          ? "text-priority-medium"
                          : "text-muted-foreground"
                      }
                    >
                      Due soon:{" "}
                      <strong className="font-semibold">{progress.dueDates.dueSoon}</strong>
                    </span>
                    <span className="text-primary">
                      Completed:{" "}
                      <strong className="font-semibold">
                        {progress.dueDates.completedWithDueDate}
                      </strong>
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded-xl border border-border bg-card/50 p-4">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Done vs. Remaining
              </h3>
              {progress.totalCards === 0 ? (
                <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed border-border bg-background/30 px-4 text-center font-mono text-xs text-muted-foreground">
                  No cards yet — 0/0 done · 0%
                </div>
              ) : (
                <ChartContainer config={DONE_REMAINING_CONFIG} className="aspect-video w-full">
                  <PieChart>
                    <ChartTooltip content={<ChartTooltipContent nameKey="status" hideLabel />} />
                    <Pie
                      data={donePieData}
                      dataKey="count"
                      nameKey="status"
                      innerRadius={45}
                      outerRadius={72}
                      strokeWidth={2}
                      stroke="var(--card)"
                    />
                    <ChartLegend content={<ChartLegendContent nameKey="status" />} />
                  </PieChart>
                </ChartContainer>
              )}
            </section>

            <section className="rounded-xl border border-border bg-card/50 p-4">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Cards per List
              </h3>
              {progress.byList.length === 0 ? (
                <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed border-border bg-background/30 px-4 text-center font-mono text-xs text-muted-foreground">
                  No lists on this board
                </div>
              ) : (
                <ChartContainer config={DONE_REMAINING_CONFIG} className="aspect-video w-full">
                  <BarChart data={progress.byList}>
                    <CartesianGrid stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="title" tickLine={false} axisLine={false} tickMargin={8} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend content={<ChartLegendContent />} />
                    <Bar
                      dataKey="done"
                      stackId="cards"
                      fill="var(--color-done)"
                      radius={[0, 0, 4, 4]}
                    />
                    <Bar
                      dataKey="remaining"
                      stackId="cards"
                      fill="var(--color-remaining)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ChartContainer>
              )}
            </section>

            <section className="rounded-xl border border-border bg-card/50 p-4">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Priority Mix
              </h3>
              <ChartContainer config={PRIORITY_CHART_CONFIG} className="aspect-video w-full">
                <BarChart data={priorityData}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartContainer>
            </section>

            <section className="rounded-xl border border-border bg-card/50 p-4">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Label Breakdown
              </h3>
              <ChartContainer config={LABEL_CHART_CONFIG} className="aspect-video w-full">
                <BarChart data={labelData}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    interval={0}
                    fontSize={10}
                  />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartContainer>
            </section>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
