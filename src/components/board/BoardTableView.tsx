import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import {
  CARD_LABEL_COLORS,
  byPosition,
  isCardLabelColor,
  useBoardActions,
  type Card,
  type List,
  type Priority,
} from "./board-data";
import { CardLabelPill } from "./ListColumn";
import { PriorityBadge } from "./PriorityBadge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type BoardTableViewProps = {
  cards: readonly Card[];
  allCards: readonly Card[];
  lists: readonly List[];
  projectId: string;
  priorityFilter: "all" | Priority | "none";
  selectedCardId?: string | null | undefined;
  onCardClick: (cardId: string) => void;
  onClearFilter?: (() => void) | undefined;
};

type SortField = "title" | "list" | "priority" | "label" | "created";
type SortDir = "asc" | "desc";
type SortState = { field: SortField; dir: SortDir };

const PRIORITY_NONE_VALUE = "__none__";

const INITIAL_SORT_DIR: Record<SortField, SortDir> = {
  title: "asc",
  list: "asc",
  priority: "desc",
  label: "asc",
  created: "desc",
};

const PRIORITY_RANK: Record<Priority, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

const CARD_LABEL_META = new Map(CARD_LABEL_COLORS.map((c) => [c.id, c]));

const COLUMNS: ReadonlyArray<{ field: SortField; label: string; headClassName?: string }> = [
  { field: "title", label: "Title" },
  { field: "list", label: "List", headClassName: "w-[11rem]" },
  { field: "priority", label: "Priority", headClassName: "w-[8.5rem]" },
  { field: "label", label: "Label", headClassName: "w-[8.5rem]" },
  { field: "created", label: "Created", headClassName: "w-[8rem]" },
];

function getPriorityRank(priority: Priority | null | undefined): number {
  if (!priority) return 0;
  return PRIORITY_RANK[priority];
}

function getLabelText(card: Card): string | null {
  if (!card.label_color || !isCardLabelColor(card.label_color)) return null;
  return CARD_LABEL_META.get(card.label_color)?.label ?? null;
}

function formatCreatedDate(iso: string): string {
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return "—";
  return new Date(timestamp).toLocaleDateString(undefined, { dateStyle: "medium" });
}

export function BoardTableView({
  cards,
  allCards,
  lists,
  projectId,
  priorityFilter,
  selectedCardId,
  onCardClick,
  onClearFilter,
}: BoardTableViewProps) {
  const actions = useBoardActions(projectId);
  const [sort, setSort] = useState<SortState>({ field: "list", dir: "asc" });

  const sortedLists = useMemo(() => [...lists].sort(byPosition), [lists]);
  const listById = useMemo(() => new Map(lists.map((l) => [l.id, l])), [lists]);

  const sortedCards = useMemo(() => {
    const factor = sort.dir === "asc" ? 1 : -1;

    const compareByListAndPosition = (a: Card, b: Card): number => {
      const posA = listById.get(a.list_id)?.position ?? Number.MAX_SAFE_INTEGER;
      const posB = listById.get(b.list_id)?.position ?? Number.MAX_SAFE_INTEGER;
      if (posA !== posB) return posA - posB;
      return a.position - b.position;
    };

    return [...cards].sort((a, b) => {
      switch (sort.field) {
        case "title": {
          const cmp = a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
          return cmp !== 0 ? cmp * factor : compareByListAndPosition(a, b);
        }
        case "list": {
          return compareByListAndPosition(a, b) * factor;
        }
        case "priority": {
          const diff = getPriorityRank(a.priority) - getPriorityRank(b.priority);
          return diff !== 0 ? diff * factor : compareByListAndPosition(a, b);
        }
        case "label": {
          const labelA = getLabelText(a);
          const labelB = getLabelText(b);
          if (labelA === null && labelB === null) return compareByListAndPosition(a, b);
          if (labelA === null) return factor;
          if (labelB === null) return -factor;
          const cmp = labelA.localeCompare(labelB, undefined, { sensitivity: "base" });
          return cmp !== 0 ? cmp * factor : compareByListAndPosition(a, b);
        }
        case "created": {
          const parsedA = Date.parse(a.created_at);
          const parsedB = Date.parse(b.created_at);
          const timeA = Number.isNaN(parsedA) ? 0 : parsedA;
          const timeB = Number.isNaN(parsedB) ? 0 : parsedB;
          const diff = timeA - timeB;
          return diff !== 0 ? diff * factor : compareByListAndPosition(a, b);
        }
      }
    });
  }, [cards, listById, sort]);

  const toggleSort = (field: SortField) => {
    setSort((prev) =>
      prev.field === field
        ? { field, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { field, dir: INITIAL_SORT_DIR[field] },
    );
  };

  const statusText =
    priorityFilter !== "all"
      ? `Showing ${cards.length} of ${allCards.length} cards`
      : `${allCards.length} card(s) · ${lists.length} list(s)`;

  return (
    <div className="glass flex flex-col overflow-hidden rounded-xl shadow-xl">
      <div className="flex shrink-0 items-center justify-between border-b border-border/70 px-4 py-2.5 text-xs text-muted-foreground">
        <span className="tabular-nums">{statusText}</span>
      </div>

      <Table className="font-mono text-xs">
        <TableHeader className="bg-card/40">
          <TableRow className="border-border/70 hover:bg-transparent">
            {COLUMNS.map((col) => {
              const isActive = sort.field === col.field;
              const ariaSort = isActive
                ? sort.dir === "asc"
                  ? "ascending"
                  : "descending"
                : "none";

              return (
                <TableHead
                  key={col.field}
                  aria-sort={ariaSort}
                  className={cn(
                    "h-9 px-3 text-[11px] uppercase tracking-wider text-muted-foreground",
                    col.headClassName,
                  )}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(col.field)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded px-1 py-0.5 font-medium transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                      isActive && "text-primary",
                    )}
                  >
                    <span>{col.label}</span>
                    {isActive ? (
                      sort.dir === "asc" ? (
                        <ArrowUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3.5 w-3.5 shrink-0 opacity-45" aria-hidden="true" />
                    )}
                  </button>
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>

        <TableBody>
          {sortedCards.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={5} className="py-10 text-center text-xs text-muted-foreground">
                {priorityFilter !== "all" && allCards.length > 0 ? (
                  <div className="flex flex-col items-center gap-3">
                    <p>No cards match the active filter.</p>
                    {onClearFilter ? (
                      <button
                        type="button"
                        onClick={onClearFilter}
                        className="rounded-md border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
                      >
                        Show all priorities
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <p>No cards on this board yet.</p>
                )}
              </TableCell>
            </TableRow>
          ) : (
            sortedCards.map((card) => {
              const labelText = getLabelText(card);

              return (
                <TableRow
                  key={card.id}
                  onClick={() => onCardClick(card.id)}
                  data-state={selectedCardId === card.id ? "selected" : undefined}
                  className="terminal-table-row cursor-pointer border-border/60"
                >
                  <TableCell className="min-w-[14rem] max-w-[26rem] px-3 py-2">
                    <div className="flex flex-col gap-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCardClick(card.id);
                        }}
                        className="break-words text-left font-medium text-foreground transition-colors hover:text-primary focus-visible:underline focus-visible:outline-none"
                      >
                        {card.title}
                      </button>
                      {card.description ? (
                        <p className="line-clamp-1 text-xs text-muted-foreground">
                          {card.description}
                        </p>
                      ) : null}
                    </div>
                  </TableCell>

                  <TableCell className="w-[11rem] px-3 py-2" onClick={(e) => e.stopPropagation()}>
                    <Select
                      value={card.list_id}
                      onValueChange={(targetListId) => {
                        if (!targetListId || targetListId === card.list_id) return;
                        const targetLength = allCards.filter(
                          (c) => c.list_id === targetListId && c.id !== card.id,
                        ).length;
                        actions.moveCardLocal(card.id, targetListId, targetLength);
                      }}
                    >
                      <SelectTrigger
                        aria-label={`List for ${card.title}`}
                        className="h-7 w-[10rem] border-border/70 bg-input/30 px-2 py-1 text-xs text-foreground hover:bg-secondary/60"
                      >
                        <SelectValue placeholder="Select list" />
                      </SelectTrigger>
                      <SelectContent className="abyssal-surface font-mono text-xs">
                        {sortedLists.map((list) => (
                          <SelectItem key={list.id} value={list.id} className="text-xs">
                            {list.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>

                  <TableCell className="w-[8.5rem] px-3 py-2" onClick={(e) => e.stopPropagation()}>
                    <Select
                      value={card.priority ?? PRIORITY_NONE_VALUE}
                      onValueChange={(val) => {
                        void actions.updateCard(card.id, {
                          priority: val === PRIORITY_NONE_VALUE ? null : (val as Priority),
                        });
                      }}
                    >
                      <SelectTrigger
                        aria-label={`Priority for ${card.title}`}
                        className="h-7 w-[7.5rem] border-border/70 bg-input/30 px-2 py-1 text-xs text-foreground hover:bg-secondary/60"
                      >
                        <SelectValue>
                          {card.priority ? (
                            <PriorityBadge priority={card.priority ?? null} />
                          ) : (
                            <span className="text-muted-foreground">None</span>
                          )}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent className="abyssal-surface font-mono text-xs">
                        <SelectItem
                          value={PRIORITY_NONE_VALUE}
                          className="text-xs text-muted-foreground"
                        >
                          None
                        </SelectItem>
                        <SelectItem value="low" className="text-xs">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-full bg-priority-low"
                            />
                            Low
                          </span>
                        </SelectItem>
                        <SelectItem value="medium" className="text-xs">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-full bg-priority-medium"
                            />
                            Medium
                          </span>
                        </SelectItem>
                        <SelectItem value="high" className="text-xs">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-full bg-priority-high"
                            />
                            High
                          </span>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </TableCell>

                  <TableCell className="w-[8.5rem] px-3 py-2">
                    {labelText ? (
                      <div className="inline-flex items-center gap-2 text-xs text-foreground">
                        <CardLabelPill
                          color={card.label_color ?? null}
                          className="mb-0 h-2 w-7 shrink-0"
                        />
                        <span>{labelText}</span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>

                  <TableCell className="w-[8rem] whitespace-nowrap px-3 py-2 tabular-nums text-xs text-muted-foreground">
                    <time dateTime={card.created_at}>{formatCreatedDate(card.created_at)}</time>
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}
