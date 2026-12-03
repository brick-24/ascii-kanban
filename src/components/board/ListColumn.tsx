import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { X } from "lucide-react";
import {
  CARD_LABEL_COLORS,
  CARD_LABEL_COLOR_CLASS,
  isCardLabelColor,
  useBoardActions,
  type Card,
  type CardLabelColor,
  type List,
  type Priority,
} from "./board-data";
import { PriorityBadge, PriorityPicker } from "./PriorityBadge";
import { cn } from "@/lib/utils";

const CARD_LABEL_META = new Map(CARD_LABEL_COLORS.map((c) => [c.id, c]));

/** Small colour-only pill bar rendered at the top of a card when a label colour is set. */
export function CardLabelPill({
  color,
  className,
}: {
  color?: CardLabelColor | null;
  className?: string;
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
  compact?: boolean;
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
  onCardClick,
}: {
  list: List;
  cards: Card[];
  totalCardCount?: number;
  onCardClick: (id: string) => void;
}) {
  const actions = useBoardActions();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: list.id,
    data: { type: "list" },
  });
  const [editingTitle, setEditingTitle] = useState(false);
  const [title, setTitle] = useState(list.title);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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
            <BoardCard key={card.id} card={card} onOpen={() => onCardClick(card.id)} />
          ))}
        </div>
      </SortableContext>

      <CardComposer listId={list.id} />
    </div>
  );
}

function BoardCard({ card, onOpen }: { card: Card; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    data: { type: "card", listId: card.list_id },
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      className={`glass cursor-pointer rounded-lg border border-border/70 p-3 text-sm text-foreground shadow-sm transition-colors hover:border-primary/40 ${
        isDragging ? "opacity-40" : ""
      }`}
    >
      <CardLabelPill color={card.label_color} />
      {card.priority && (
        <div className="mb-1.5">
          <PriorityBadge priority={card.priority} />
        </div>
      )}
      <p className="break-words">{card.title}</p>
      {card.description && (
        <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">{card.description}</p>
      )}
    </div>
  );
}

function CardComposer({ listId }: { listId: string }) {
  const actions = useBoardActions();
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
