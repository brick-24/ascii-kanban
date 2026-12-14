import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { Activity, ArrowLeft, Bot, Check, Copy, Plus } from "lucide-react";
import {
  boardQueryKey,
  byPosition,
  getActiveProjectId,
  getBoardProgress,
  importBoardPayload,
  useBoard,
  useBoardActions,
  type Board as BoardType,
  type BoardProgress,
  type Card,
  type Priority,
} from "./board-data";
import { CardLabelPill, ListColumn } from "./ListColumn";
import { CardDetail } from "./CardDetail";
import { BoardTableView } from "./BoardTableView";
import { PriorityBadge } from "./PriorityBadge";
import { TelemetryDashboard } from "./TelemetryDashboard";
import { createBoardCollisionDetection } from "./collision-detection";
import { decodeImportPayload } from "@/lib/agent-import";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type PriorityFilter = "all" | Priority | "none";
export type BoardViewMode = "board" | "table";

const VIEW_MODE_STORAGE_KEY = "shark_board_view_mode";

const PRIORITY_FILTER_OPTIONS: ReadonlyArray<{
  value: PriorityFilter;
  label: string;
  dotClass?: string;
  activeClass: string;
}> = [
  {
    value: "all",
    label: "All",
    activeClass: "border-primary/40 bg-primary/15 text-primary",
  },
  {
    value: "high",
    label: "High",
    dotClass: "bg-priority-high",
    activeClass: "border-priority-high/40 bg-priority-high/15 text-priority-high",
  },
  {
    value: "medium",
    label: "Medium",
    dotClass: "bg-priority-medium",
    activeClass: "border-priority-medium/40 bg-priority-medium/15 text-priority-medium",
  },
  {
    value: "low",
    label: "Low",
    dotClass: "bg-priority-low",
    activeClass: "border-priority-low/40 bg-priority-low/15 text-priority-low",
  },
  {
    value: "none",
    label: "None",
    activeClass: "border-border bg-secondary text-foreground",
  },
];

export function Board() {
  const projectId = getActiveProjectId();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { import?: string; project?: string };
  const importParam = search.import;
  const processedImportRef = useRef<string | null>(null);
  const { data, isLoading, error, refetch } = useBoard(projectId);
  const actions = useBoardActions(projectId);
  const [activeCard, setActiveCard] = useState<Card | null>(null);
  const activeSourceList = useRef<string | null>(null);
  const activeCurrentList = useRef<string | null>(null);
  const lastOverId = useRef<UniqueIdentifier | null>(null);
  const dragJustEnded = useRef(0);
  const [detailCardId, setDetailCardId] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [viewMode, setViewMode] = useState<BoardViewMode>(() => {
    if (typeof window === "undefined") return "board";
    try {
      return window.localStorage.getItem(VIEW_MODE_STORAGE_KEY) === "table" ? "table" : "board";
    } catch {
      return "board";
    }
  });

  const handleViewModeChange = (nextMode: BoardViewMode) => {
    setViewMode(nextMode);
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage write errors (e.g. private browsing / quota exceeded).
    }
  };

  const collisionDetection = useMemo(
    () =>
      createBoardCollisionDetection({
        activeListIdRef: activeCurrentList,
        lastOverIdRef: lastOverId,
      }),
    [],
  );

  useEffect(() => {
    if (!importParam || processedImportRef.current === importParam) return;
    processedImportRef.current = importParam;

    const payload = decodeImportPayload(importParam);
    let nextProjectId = projectId;

    if (!payload) {
      toast.error("Invalid import link — could not decode board data.");
    } else {
      const result = importBoardPayload(payload, projectId);
      nextProjectId = result.projectId;
      void queryClient.invalidateQueries({ queryKey: boardQueryKey(result.projectId) });
      const cardLabel = `${result.addedCards} card${result.addedCards === 1 ? "" : "s"}`;
      const listLabel =
        result.addedLists > 0
          ? ` and ${result.addedLists} new list${result.addedLists === 1 ? "" : "s"}`
          : "";
      toast.success(`Imported ${cardLabel}${listLabel} into your board.`);
    }

    void navigate({
      to: "/board",
      search: (prev) => {
        const next = { ...(prev as Record<string, unknown>) };
        delete next["import"];
        if (nextProjectId !== projectId && "project" in next) {
          next["project"] = nextProjectId;
        }
        return next;
      },
      replace: true,
    });
  }, [importParam, navigate, projectId, queryClient]);

  const progress = useMemo(() => (data ? getBoardProgress(data) : null), [data]);

  const lists = useMemo(() => (data ? [...data.lists].sort(byPosition) : []), [data]);
  const cardsByList = useMemo(() => {
    const map = new Map<string, Card[]>();
    for (const l of lists) map.set(l.id, []);
    if (data) for (const c of [...data.cards].sort(byPosition)) map.get(c.list_id)?.push(c);
    return map;
  }, [data, lists]);
  const filteredCardsByList = useMemo(() => {
    if (priorityFilter === "all") return cardsByList;
    const map = new Map<string, Card[]>();
    for (const [listId, cards] of cardsByList) {
      map.set(
        listId,
        cards.filter((c) =>
          priorityFilter === "none" ? !c.priority : c.priority === priorityFilter,
        ),
      );
    }
    return map;
  }, [cardsByList, priorityFilter]);
  const listCardCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const [listId, cards] of cardsByList) {
      map.set(listId, cards.length);
    }
    return map;
  }, [cardsByList]);
  const filteredCards = useMemo(() => {
    const result: Card[] = [];
    for (const l of lists) {
      result.push(...(filteredCardsByList.get(l.id) ?? []));
    }
    return result;
  }, [lists, filteredCardsByList]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (isLoading || !data || !progress) {
    return (
      <div className="relative z-10 flex h-screen flex-col items-center justify-center gap-3">
        <p className="text-sm text-muted-foreground">{isLoading ? "Filling the tank…" : ""}</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="relative z-10 flex h-screen flex-col items-center justify-center gap-4 px-4 text-center">
        <p className="text-sm text-muted-foreground">Your board drifted out of reach.</p>
        <button
          onClick={() => void refetch()}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          Try again
        </button>
      </div>
    );
  }

  function onDragStart(e: DragStartEvent) {
    const type = e.active.data.current?.["type"];
    if (type === "card") {
      const card = data?.cards.find((c) => c.id === e.active.id);
      if (card) {
        setActiveCard(card);
        activeSourceList.current = card.list_id;
        activeCurrentList.current = card.list_id;
        lastOverId.current = card.id;
      }
    }
  }

  function onDragOver(e: DragOverEvent) {
    if (e.active.data.current?.["type"] !== "card" || !e.over) return;
    const overData = e.over.data.current as { type?: string; listId?: string } | undefined;
    const activeListId =
      activeCurrentList.current ?? (e.active.data.current?.["listId"] as string | undefined);
    if (!activeListId) return;

    let toListId: string | null = null;
    let toIndex = 0;
    if (overData?.type === "card" && overData.listId) {
      toListId = overData.listId;
      if (toListId === activeListId) return;
      // Resolve indices by id against the unfiltered cardsByList so priority-filtered views stay consistent.
      const target = cardsByList.get(toListId) ?? [];
      const idx = target.findIndex((c) => c.id === e.over!.id);
      if (idx < 0) return;
      toIndex = idx;
    } else if (overData?.type === "list") {
      toListId = String(e.over.id);
      if (toListId === activeListId) return;
      toIndex = cardsByList.get(toListId)?.length ?? 0;
    } else {
      return;
    }
    actions.moveCardLocal(String(e.active.id), toListId, toIndex);
    setActiveCard((c) => (c ? { ...c, list_id: toListId! } : c));
    activeCurrentList.current = toListId;
  }

  function onDragEnd(e: DragEndEvent) {
    dragJustEnded.current = Date.now();
    const type = e.active.data.current?.["type"];
    if (type === "card") {
      const card = data?.cards.find((c) => c.id === e.active.id);
      if (card) {
        const overData = e.over?.data.current as { type?: string; listId?: string } | undefined;
        if (
          e.over &&
          overData?.type === "card" &&
          overData.listId === card.list_id &&
          // Only a true same-list reorder: if onDragOver already moved the card across lists,
          // card.list_id (and the sortable's live data.listId) now point at the destination,
          // and re-applying moveCardLocal would shift the drop by one slot.
          card.list_id === activeSourceList.current &&
          e.over.id !== e.active.id
        ) {
          // Resolve against unfiltered cardsByList by id so priority-filtered drops map to the true index.
          const overIdx = (cardsByList.get(card.list_id) ?? []).findIndex(
            (c) => c.id === e.over!.id,
          );
          if (overIdx >= 0) {
            actions.moveCardLocal(card.id, card.list_id, overIdx);
          }
        }
        void actions.persistCardMove(card.list_id, card.list_id);
      }
    } else if (type === "list" && e.over) {
      const overData = e.over.data.current as { type?: string; listId?: string } | undefined;
      const overListId = overData?.type === "list" ? String(e.over.id) : (overData?.listId ?? null);
      if (overListId && overListId !== e.active.id) {
        actions.moveListLocal(String(e.active.id), overListId);
        void actions.persistListMove();
      }
    }
    setActiveCard(null);
    activeSourceList.current = null;
    activeCurrentList.current = null;
    lastOverId.current = null;
  }

  function onDragCancel() {
    setActiveCard(null);
    activeSourceList.current = null;
    activeCurrentList.current = null;
    lastOverId.current = null;
  }

  const detailCard = detailCardId ? (data.cards.find((c) => c.id === detailCardId) ?? null) : null;
  const openCardDetail = (id: string) => {
    if (Date.now() - dragJustEnded.current < 150) return;
    setDetailCardId(id);
  };

  return (
    <div className="relative z-10 flex h-screen flex-col overflow-hidden">
      <BoardHeader
        key={data.board.id}
        board={data.board}
        projectId={projectId}
        progress={progress}
        priorityFilter={priorityFilter}
        onPriorityFilterChange={setPriorityFilter}
        viewMode={viewMode}
        onViewModeChange={handleViewModeChange}
      />

      {viewMode === "board" ? (
        <DndContext
          sensors={sensors}
          collisionDetection={collisionDetection}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={onDragCancel}
        >
          <div className="board-scroll flex flex-1 items-stretch gap-4 overflow-x-auto overflow-y-hidden px-6 pb-6 pt-1">
            <SortableContext
              items={lists.map((l) => l.id)}
              strategy={horizontalListSortingStrategy}
            >
              {lists.map((list) => (
                <ListColumn
                  key={list.id}
                  list={list}
                  cards={filteredCardsByList.get(list.id) ?? []}
                  {...(priorityFilter !== "all"
                    ? { totalCardCount: listCardCounts.get(list.id) ?? 0 }
                    : {})}
                  projectId={projectId}
                  allLists={lists}
                  listCardCounts={listCardCounts}
                  onCardClick={openCardDetail}
                />
              ))}
            </SortableContext>
            <AddListForm onAdd={actions.addList} />
          </div>

          <DragOverlay dropAnimation={null}>
            {activeCard ? (
              <div className="w-64 rotate-2 rounded-lg border border-primary/50 bg-card p-3 text-sm shadow-2xl">
                <CardLabelPill color={activeCard.label_color ?? null} />
                {activeCard.priority && (
                  <div className="mb-1.5">
                    <PriorityBadge priority={activeCard.priority} />
                  </div>
                )}
                <p className="break-words">{activeCard.title}</p>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      ) : (
        <div className="board-scroll flex-1 overflow-auto px-6 pb-6 pt-1">
          <BoardTableView
            cards={filteredCards}
            allCards={data.cards}
            lists={lists}
            projectId={projectId}
            priorityFilter={priorityFilter}
            selectedCardId={detailCardId}
            onCardClick={openCardDetail}
            onClearFilter={() => setPriorityFilter("all")}
          />
        </div>
      )}

      {detailCard && (
        <CardDetail
          card={detailCard}
          projectId={projectId}
          lists={lists}
          onClose={() => setDetailCardId(null)}
        />
      )}
    </div>
  );
}

function BoardHeader({
  board,
  projectId,
  progress,
  priorityFilter,
  onPriorityFilterChange,
  viewMode,
  onViewModeChange,
}: {
  board: BoardType;
  projectId: string;
  progress: BoardProgress;
  priorityFilter: PriorityFilter;
  onPriorityFilterChange: (filter: PriorityFilter) => void;
  viewMode: BoardViewMode;
  onViewModeChange: (mode: BoardViewMode) => void;
}) {
  const actions = useBoardActions(projectId);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(board.title);
  const [agentOpen, setAgentOpen] = useState(false);
  const [telemetryOpen, setTelemetryOpen] = useState(false);

  const saveTitle = () => {
    setEditing(false);
    const t = title.trim();
    if (t && t !== board.title) void actions.renameBoard(t);
    else setTitle(board.title);
  };

  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-4">
      <div className="flex min-w-0 items-center gap-3">
        <span className="hidden items-center gap-2 text-sm font-bold tracking-tight text-primary sm:flex">
          <span aria-hidden="true">{"><(((°>"}</span> Shark Board
        </span>
        {editing ? (
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={saveTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveTitle();
              if (e.key === "Escape") {
                setTitle(board.title);
                setEditing(false);
              }
            }}
            className="w-56 rounded-md border border-input bg-input/40 px-2 py-1 text-sm font-semibold outline-none focus:border-primary/60"
          />
        ) : (
          <button
            onClick={() => setEditing(true)}
            className="truncate rounded-md px-2 py-1 text-sm font-semibold text-foreground hover:bg-secondary/60"
            title="Rename board"
          >
            {board.title}
          </button>
        )}
      </div>

      <div
        role="group"
        aria-label="Filter by priority"
        className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card/50 p-1"
      >
        {PRIORITY_FILTER_OPTIONS.map((opt) => {
          const active = priorityFilter === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onPriorityFilterChange(opt.value)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors",
                active
                  ? opt.activeClass
                  : "border-transparent text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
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

      <Tabs
        value={viewMode}
        onValueChange={(v) => {
          if (v === "board" || v === "table") onViewModeChange(v);
        }}
      >
        <TabsList aria-label="Board view" className="h-auto border border-border bg-card/50 p-1">
          <TabsTrigger
            value="board"
            className="rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground data-[state=active]:border data-[state=active]:border-primary/40 data-[state=active]:bg-primary/15 data-[state=active]:text-primary data-[state=active]:shadow-none"
          >
            Kanban
          </TabsTrigger>
          <TabsTrigger
            value="table"
            className="rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground data-[state=active]:border data-[state=active]:border-primary/40 data-[state=active]:bg-primary/15 data-[state=active]:text-primary data-[state=active]:shadow-none"
          >
            Table
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="ml-auto flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid="board-progress-trigger"
          aria-label={`Open board telemetry: ${progress.doneCards} of ${progress.totalCards} cards done, ${progress.completionPercent}%`}
          onClick={() => setTelemetryOpen(true)}
          className="inline-flex items-center gap-2.5 rounded-lg border border-border bg-card/50 px-3 py-1.5 text-xs transition-colors hover:border-primary/50 hover:bg-secondary/60"
        >
          <Activity className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="font-mono font-medium tabular-nums text-foreground">
            {progress.doneCards}/{progress.totalCards} done · {progress.completionPercent}%
          </span>
          <Progress
            value={progress.completionPercent}
            aria-label="Board completion progress"
            className="h-1.5 w-16 sm:w-20"
          />
        </button>
        <button
          type="button"
          onClick={() => setAgentOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
        >
          <Bot className="h-3.5 w-3.5" /> Connect your agent
        </button>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Projects
        </Link>
      </div>
      <TelemetryDashboard
        open={telemetryOpen}
        onOpenChange={setTelemetryOpen}
        boardTitle={board.title}
        progress={progress}
      />
      <ConnectAgentDialog open={agentOpen} onOpenChange={setAgentOpen} projectName={board.title} />
    </header>
  );
}

function ConnectAgentDialog({
  open,
  onOpenChange,
  projectName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectName: string;
}) {
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const endpoint = `${origin}/api/import`;

  const agentPrompt = [
    `Send my tasks to Shark Board project "${projectName}" by POSTing JSON to:`,
    endpoint,
    "",
    "Minimal JSON schema:",
    JSON.stringify(
      {
        project: projectName,
        lists: [
          {
            title: "Backlog",
            cards: [{ title: "Task title", description: "Optional", priority: "high" }],
          },
        ],
        cards: [{ list: "In progress", title: "Loose card", description: "Optional" }],
      },
      null,
      2,
    ),
    "",
    "Return the `url` from the JSON response so I can open it in my browser.",
  ].join("\n");

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(agentPrompt);
      setCopiedPrompt(true);
      toast.success("Prompt copied for your agent.");
      setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      toast.error("Could not access clipboard.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass border-border text-foreground sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Bot className="h-4 w-4 text-primary" /> Connect your agent
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Have any AI agent POST tasks to this endpoint to generate a one-click import link for{" "}
            <span className="font-medium text-foreground">{projectName}</span>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-xs">
          <div>
            <p className="mb-1 text-muted-foreground">Import endpoint</p>
            <code className="block w-full truncate rounded-lg border border-border bg-input/40 px-3 py-2 font-mono text-primary">
              {endpoint}
            </code>
          </div>

          <div>
            <p className="mb-1 text-muted-foreground">Minimal JSON payload</p>
            <pre className="overflow-x-auto rounded-lg border border-border bg-input/40 p-3 font-mono text-[11px] leading-relaxed text-foreground">
              {JSON.stringify(
                {
                  project: projectName,
                  lists: [
                    {
                      title: "Backlog",
                      cards: [{ title: "Task", description: "Notes", priority: "high" }],
                    },
                  ],
                  cards: [{ list: "In progress", title: "Quick task" }],
                },
                null,
                2,
              )}
            </pre>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyPrompt()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {copiedPrompt ? (
              <>
                <Check className="h-3.5 w-3.5" /> Copied prompt for your agent
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> Copy prompt for your agent
              </>
            )}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AddListForm({ onAdd }: { onAdd: (title?: string) => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");

  const submit = () => {
    const t = title.trim();
    if (t) onAdd(t);
    setTitle("");
    setOpen(false);
  };

  return (
    <div className="w-72 shrink-0 self-start">
      {open ? (
        <div className="glass rounded-xl p-3">
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
              if (e.key === "Escape") {
                setTitle("");
                setOpen(false);
              }
            }}
            placeholder="List name…"
            className="w-full rounded-lg border border-input bg-input/40 px-3 py-2 text-sm outline-none placeholder:text-muted-foreground/60 focus:border-primary/60"
          />
          <div className="mt-2 flex items-center gap-2">
            <button
              onClick={submit}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
            >
              Add list
            </button>
            <button
              onClick={() => {
                setTitle("");
                setOpen(false);
              }}
              className="rounded-lg px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setOpen(true)}
          className="inline-flex w-full items-center gap-2 rounded-xl border border-dashed border-border px-3 py-3 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
        >
          <Plus className="h-4 w-4" /> Add another list
        </button>
      )}
    </div>
  );
}
