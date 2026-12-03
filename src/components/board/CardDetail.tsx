import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useBoardActions, type Card } from "./board-data";
import { CardLabelPicker, CardLabelPill } from "./ListColumn";
import { PriorityPicker } from "./PriorityBadge";

export function CardDetail({ card, onClose }: { card: Card; onClose: () => void }) {
  const actions = useBoardActions();
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description ?? "");

  useEffect(() => {
    setTitle(card.title);
    setDescription(card.description ?? "");
  }, [card.id, card.title, card.description]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const saveTitle = () => {
    const t = title.trim();
    if (t && t !== card.title) void actions.updateCard(card.id, { title: t });
    else if (!t) setTitle(card.title);
  };

  const saveDescription = () => {
    const d = description.trim();
    if (d !== (card.description ?? ""))
      void actions.updateCard(card.id, { description: d || null });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-24"
      onClick={onClose}
    >
      <div
        className="glass w-full max-w-xl rounded-xl p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <CardLabelPill color={card.label_color} className="mb-3 h-2.5 w-12" />
        <div className="flex items-start gap-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={saveTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
            className="w-full bg-transparent text-lg font-semibold text-foreground outline-none"
          />
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Added {new Date(card.created_at).toLocaleDateString(undefined, { dateStyle: "medium" })}
        </p>

        <span className="mt-5 block text-[11px] uppercase tracking-widest text-muted-foreground">
          Label colour
        </span>
        <div className="mt-2">
          <CardLabelPicker
            value={card.label_color ?? null}
            onChange={(label_color) => void actions.updateCard(card.id, { label_color })}
          />
        </div>

        <span className="mt-5 block text-[11px] uppercase tracking-widest text-muted-foreground">
          Priority
        </span>
        <div className="mt-2">
          <PriorityPicker
            value={card.priority ?? null}
            onChange={(priority) => void actions.updateCard(card.id, { priority })}
          />
        </div>

        <label className="mt-5 block text-[11px] uppercase tracking-widest text-muted-foreground">
          Description
        </label>
        <textarea
          rows={5}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={saveDescription}
          placeholder="Notes, links, acceptance criteria…"
          className="mt-2 w-full resize-none rounded-lg border border-input bg-input/40 p-3 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-primary/60"
        />

        <div className="mt-5 flex items-center justify-between">
          <button
            onClick={() => {
              void actions.deleteCard(card.id);
              onClose();
            }}
            className="rounded-lg border border-destructive/40 px-3 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10"
          >
            Delete card
          </button>
          <button
            onClick={onClose}
            className="rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
