import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Check, X } from "lucide-react";
import {
  CARD_LABEL_COLORS,
  CARD_LABEL_COLOR_CLASS,
  PRIORITY_LEVELS,
  byPosition,
  isCardLabelColor,
  useBoard,
  useBoardActions,
  type Card,
  type CardLabelColor,
  type List,
  type Priority,
} from "./board-data";
import { PriorityBadge, PriorityPicker } from "./PriorityBadge";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { cn } from "@/lib/utils";

const CARD_LABEL_META = new Map(CARD_LABEL_COLORS.map((c) => [c.id, c]));

const PRIORITY_MENU_LABELS: Record<Priority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

const PRIORITY_DOT_CLASSES: Record<Priority, string> = {
  low: "bg-priority-low",
  medium: "bg-priority-medium",
  high: "bg-priority-high",
};

/** Small colour-only pill bar rendered at the top of a card when a label colour is set. */
export function CardLabelPill({
  color,
  className,
}: {
  color?: CardLabelColor | null | undefined;
  className?: string | undefined;
}) {
  if (!color || !isCardLabelColor(color)) return null;
  const meta = CARD_LABEL_META.get(color);
  return (
    <span
      data-label-color={color}
      aria-label={meta ? `${meta.label} label` : `${color} label`}
      title={meta ? `${meta.label} label` : `${color} label`}
      className={cn("mb-2 block h-2 w-10 rounded-full", CARD_LABEL_COLOR_CLASS[color], className)}
    />
  );
}

/** Accessible palette picker for selecting a card label colour or clearing it. */
export function CardLabelPicker({
  value,
  onChange,
  compact,
}: {
  value: CardLabelColor | null;
  onChange: (value: CardLabelColor | null) => void;
  compact?: boolean | undefined;
}) {
  return (
    <div
      role="group"
      aria-label="Label colour"
      className={cn("flex flex-wrap items-center", compact ? "gap-1.5" : "gap-2")}
    >
      <button
        type="button"
        aria-pressed={value === null}
        onClick={() => onChange(null)}
        className={cn(
          "inline-flex items-center rounded-md border font-mono font-medium transition-colors",
          compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
          value === null
            ? "border-primary/50 bg-primary/15 text-foreground"
            : "border-border/70 bg-input/30 text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
        )}
      >
        None
      </button>
      {CARD_LABEL_COLORS.map((opt) => {
        const selected = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-label={opt.label}
            title={opt.label}
            aria-pressed={selected}
            onClick={() => onChange(selected ? null : opt.id)}
            className={cn(
              "rounded-full transition-all",
              opt.className,
              compact ? "h-4 w-7" : "h-5 w-9",
              selected
                ? "ring-2 ring-foreground ring-offset-2 ring-offset-card"
                : "opacity-80 hover:opacity-100",
            )}
          />
        );
      })}
    </div>
  );
}

export function ListColumn({
  list,
  cards,
  totalCardCount,
  projectId,
  allLists,
  listCardCounts,
  onCardClick,
}: {
  list: List;
  cards: Card[];
  totalCardCount?: number | undefined;
  projectId?: string | undefined;
  allLists?: readonly List[] | undefined;
  listCardCounts?: ReadonlyMap<string, number> | undefined;
  onCardClick: (id: string) => void;
}) {
  const actions = useBoardActions(projectId);
  const { data: boardData } = useBoard(projectId);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: list.id,
    data: { type: "list" },
  });
  const [editingTitle, setEditingTitle] = useState(false);
  const [title, setTitle] = useState(list.title);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resolvedLists = useMemo(
    () => [...(allLists ?? boardData?.lists ?? [list])].sort(byPosition),
    [allLists, boardData?.lists, list],
  );

  const resolvedListCardCounts = useMemo<ReadonlyMap<string, number>>(() => {
    if (listCardCounts) return listCardCounts;
    const counts = new Map<string, number>();
    if (boardData) {
      for (const c of boardData.cards) {
        counts.set(c.list_id, (counts.get(c.list_id) ?? 0) + 1);
      }
    } else {
      counts.set(list.id, totalCardCount ?? cards.length);
    }
    return counts;
  }, [listCardCounts, boardData, list.id, totalCardCount, cards.length]);

  useEffect(() => setTitle(list.title), [list.title]);
  useEffect(
    () => () => {
      if (deleteTimer.current) clearTimeout(deleteTimer.current);
    },
    [],
  );

  const saveTitle = () => {
    setEditingTitle(false);
    const t = title.trim();
    if (t && t !== list.title) void actions.renameList(list.id, t);
    else setTitle(list.title);
  };

  function handleDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      deleteTimer.current = setTimeout(() => setConfirmDelete(false), 2500);
      return;
    }
    if (deleteTimer.current) clearTimeout(deleteTimer.current);
    void actions.deleteList(list.id);
  }

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`glass flex h-full w-72 shrink-0 flex-col rounded-xl shadow-xl ${
        isDragging ? "opacity-60 ring-2 ring-primary/50" : ""
      }`}
    >
      <div className="flex items-center gap-1.5 px-3 pb-1 pt-3">
        <button
          {...attributes}
          {...listeners}
          aria-label="Drag list"
          className="touch-none cursor-grab px-0.5 text-sm text-muted-foreground hover:text-foreground active:cursor-grabbing"
        >
          ⠿
        </button>
        {editingTitle ? (
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={saveTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveTitle();
              if (e.key === "Escape") {
                setTitle(list.title);
                setEditingTitle(false);
              }
            }}
            className="w-full rounded-md border border-input bg-input/40 px-2 py-1 text-sm font-semibold outline-none focus:border-primary/60"
          />
        ) : (
          <button
            onClick={() => setEditingTitle(true)}
            className="min-w-0 flex-1 truncate rounded-md px-1 py-1 text-left text-sm font-semibold text-foreground hover:bg-secondary/60"
            title="Rename list"
          >
            {list.title}
          </button>
        )}
        <span className="text-xs text-muted-foreground">
          {totalCardCount !== undefined ? `${cards.length}/${totalCardCount}` : cards.length}
        </span>
        <button
          onClick={handleDelete}
          className={`rounded-md px-1.5 py-1 text-xs transition-colors ${
            confirmDelete
              ? "bg-destructive/20 text-destructive"
              : "text-muted-foreground hover:text-destructive"
          }`}
          title="Delete list"
        >
          {confirmDelete ? "Sure?" : "×"}
        </button>
      </div>

      <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
        <div className="board-scroll flex min-h-2 flex-1 flex-col gap-2 overflow-y-auto px-3 py-1">
          {cards.map((card) => (
            <BoardCard
              key={card.id}
              card={card}
              projectId={projectId}
              lists={resolvedLists}
              listCardCounts={resolvedListCardCounts}
              onOpen={() => onCardClick(card.id)}
            />
          ))}
        </div>
      </SortableContext>

      <CardComposer listId={list.id} projectId={projectId} />
    </div>
  );
}

function BoardCard({
  card,
  projectId,
  lists,
  listCardCounts,
  onOpen,
}: {
  card: Card;
  projectId?: string | undefined;
  lists: readonly List[];
  listCardCounts: ReadonlyMap<string, number>;
  onOpen: () => void;
}) {
  const actions = useBoardActions(projectId);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    data: { type: "card", listId: card.list_id },
  });

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={setNodeRef}
          style={{ transform: CSS.Translate.toString(transform), transition }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            if (e.target instanceof Element && e.target.closest("[data-card-drag-handle]")) return;
            listeners?.["onPointerDown"]?.(e);
          }}
          className={cn(
            "glass group relative rounded-lg border border-border/70 text-sm text-foreground shadow-sm transition-colors hover:border-primary/40",
            isDragging && "opacity-40",
          )}
        >
          <div
            role="button"
            tabIndex={0}
            onClick={onOpen}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpen();
              }
            }}
            className="w-full cursor-pointer rounded-lg p-3 pr-7 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CardLabelPill color={card.label_color} />
            {card.priority && (
              <div className="mb-1.5">
                <PriorityBadge priority={card.priority} />
              </div>
            )}
            <p className="break-words">{card.title}</p>
            {card.description && (
              <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">
                {card.description}
              </p>
            )}
          </div>
          <button
            type="button"
            data-card-drag-handle
            {...attributes}
            {...listeners}
            aria-label={`Drag card ${card.title}`}
            className="absolute right-1.5 top-2 touch-none cursor-grab rounded p-0.5 text-xs text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring group-hover:opacity-100 active:cursor-grabbing"
          >
            ⠿
          </button>
        </div>
      </ContextMenuTrigger>

      <ContextMenuContent className="abyssal-surface w-52 font-mono text-xs">
        <ContextMenuItem onSelect={onOpen}>Open inspector</ContextMenuItem>
        <ContextMenuSeparator />

        <ContextMenuSub>
          <ContextMenuSubTrigger>Priority</ContextMenuSubTrigger>
          <ContextMenuPortal>
            <ContextMenuSubContent className="abyssal-surface font-mono text-xs">
              <ContextMenuItem
                onSelect={() => void actions.updateCard(card.id, { priority: null })}
              >
                None
                {!card.priority && <Check className="ml-auto h-3.5 w-3.5" />}
              </ContextMenuItem>
              {PRIORITY_LEVELS.map((p) => (
                <ContextMenuItem
                  key={p}
                  onSelect={() => void actions.updateCard(card.id, { priority: p })}
                >
                  <span
                    aria-hidden="true"
                    className={cn("mr-2 h-2 w-2 rounded-full", PRIORITY_DOT_CLASSES[p])}
                  />
                  {PRIORITY_MENU_LABELS[p]}
                  {card.priority === p && <Check className="ml-auto h-3.5 w-3.5" />}
                </ContextMenuItem>
              ))}
            </ContextMenuSubContent>
          </ContextMenuPortal>
        </ContextMenuSub>

        <ContextMenuSub>
          <ContextMenuSubTrigger>Label colour</ContextMenuSubTrigger>
          <ContextMenuPortal>
            <ContextMenuSubContent className="abyssal-surface font-mono text-xs">
              <ContextMenuItem
                onSelect={() => void actions.updateCard(card.id, { label_color: null })}
              >
                None
                {!card.label_color && <Check className="ml-auto h-3.5 w-3.5" />}
              </ContextMenuItem>
              {CARD_LABEL_COLORS.map((opt) => (
                <ContextMenuItem
                  key={opt.id}
                  onSelect={() => void actions.updateCard(card.id, { label_color: opt.id })}
                >
                  <span
                    aria-hidden="true"
                    className={cn("mr-2 h-2.5 w-4 rounded-full", opt.className)}
                  />
                  {opt.label}
                  {card.label_color === opt.id && <Check className="ml-auto h-3.5 w-3.5" />}
                </ContextMenuItem>
              ))}
            </ContextMenuSubContent>
          </ContextMenuPortal>
        </ContextMenuSub>

        <ContextMenuSub>
          <ContextMenuSubTrigger>Move to list</ContextMenuSubTrigger>
          <ContextMenuPortal>
            <ContextMenuSubContent className="abyssal-surface font-mono text-xs">
              {lists.map((l) => {
                const isCurrent = l.id === card.list_id;
                return (
                  <ContextMenuItem
                    key={l.id}
                    disabled={isCurrent}
                    onSelect={() => {
                      if (!isCurrent) {
                        actions.moveCardLocal(card.id, l.id, listCardCounts.get(l.id) ?? 0);
                      }
                    }}
                  >
                    <span className="truncate">{l.title}</span>
                    {isCurrent && <Check className="ml-auto h-3.5 w-3.5 shrink-0" />}
                  </ContextMenuItem>
                );
              })}
            </ContextMenuSubContent>
          </ContextMenuPortal>
        </ContextMenuSub>

        <ContextMenuSeparator />

        <ContextMenuItem
          onSelect={() =>
            void actions.addCard(card.list_id, `${card.title} (copy)`, {
              description: card.description ?? null,
              priority: card.priority ?? null,
              label_color: card.label_color ?? null,
            })
          }
        >
          Duplicate card
        </ContextMenuItem>

        <ContextMenuSeparator />

        <ContextMenuItem
          className="text-destructive focus:bg-destructive/15 focus:text-destructive"
          onSelect={() => void actions.deleteCard(card.id)}
        >
          Delete card
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

function CardComposer({ listId, projectId }: { listId: string; projectId?: string | undefined }) {
  const actions = useBoardActions(projectId);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [showDescription, setShowDescription] = useState(false);
  const [priority, setPriority] = useState<Priority | null>(null);
  const [labelColor, setLabelColor] = useState<CardLabelColor | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (showDescription) {
      descriptionRef.current?.focus();
    }
  }, [showDescription]);

  const resetAndClose = () => {
    setTitle("");
    setDescription("");
    setShowDescription(false);
    setPriority(null);
    setLabelColor(null);
    setOpen(false);
  };

  const submitCard = () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      resetAndClose();
      return;
    }
    const trimmedDescription = description.trim();
    void actions.addCard(listId, trimmedTitle, {
      description: trimmedDescription || null,
      priority,
      label_color: labelColor,
    });
    setTitle("");
    setDescription("");
    setShowDescription(false);
    setPriority(null);
    setLabelColor(null);
    titleRef.current?.focus();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    submitCard();
  };

  return (
    <div className="px-3 pb-3 pt-1">
      {open ? (
        <form onSubmit={submit} className="space-y-1.5">
          <input
            ref={titleRef}
            type="text"
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                if (showDescription) {
                  descriptionRef.current?.focus();
                } else {
                  setShowDescription(true);
                }
              } else if (e.key === "Enter") {
                e.preventDefault();
                submitCard();
              } else if (e.key === "Escape") {
                resetAndClose();
              }
            }}
            placeholder="Enter a title for this card…"
            className="w-full rounded-lg border border-input bg-input/40 px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground/60 focus:border-primary/60"
          />
          {showDescription ? (
            <textarea
              ref={descriptionRef}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitCard();
                } else if (e.key === "Escape") {
                  resetAndClose();
                }
              }}
              placeholder="Add a description (optional)…"
              className="w-full resize-none rounded-lg border border-input bg-input/40 px-2.5 py-1.5 text-xs outline-none placeholder:text-muted-foreground/60 focus:border-primary/60"
            />
          ) : (
            <button
              type="button"
              onClick={() => setShowDescription(true)}
              className="block text-[11px] text-muted-foreground transition-colors hover:text-foreground"
            >
              + Add description <span className="opacity-60">(Ctrl+Enter)</span>
            </button>
          )}
          <CardLabelPicker compact value={labelColor} onChange={setLabelColor} />
          <PriorityPicker compact value={priority} onChange={setPriority} />
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="submit"
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
            >
              Add card
            </button>
            <button
              type="button"
              onClick={resetAndClose}
              aria-label="Cancel"
              className="rounded-lg p-1.5 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </form>
      ) : (
        <button
          onClick={() => setOpen(true)}
          className="w-full rounded-lg px-2 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
        >
          + Add a card
        </button>
      )}
    </div>
  );
}
