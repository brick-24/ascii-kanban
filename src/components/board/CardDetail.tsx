import { useEffect, useMemo, useRef, useState } from "react";
import {
  byPosition,
  getActiveProjectId,
  useBoard,
  useBoardActions,
  type Card,
  type List,
} from "./board-data";
import { CardLabelPicker, CardLabelPill } from "./ListColumn";
import { PriorityPicker } from "./PriorityBadge";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";

export function CardDetail({
  card,
  projectId,
  lists,
  onClose,
}: {
  card: Card;
  projectId?: string | undefined;
  lists?: readonly List[] | undefined;
  onClose: () => void;
}) {
  const resolvedProjectId = projectId ?? getActiveProjectId();
  const actions = useBoardActions(resolvedProjectId);
  const boardQuery = useBoard(resolvedProjectId);
  const isMobile = useIsMobile();

  const sortedLists = useMemo(
    () => [...(lists ?? boardQuery.data?.lists ?? [])].sort(byPosition),
    [lists, boardQuery.data?.lists],
  );

  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description ?? "");
  const titleRef = useRef(card.title);
  const descriptionRef = useRef(card.description ?? "");
  const deletedRef = useRef(false);

  useEffect(() => {
    const nextDescription = card.description ?? "";
    setTitle(card.title);
    setDescription(nextDescription);
    titleRef.current = card.title;
    descriptionRef.current = nextDescription;
  }, [card.id, card.title, card.description]);

  useEffect(() => {
    deletedRef.current = false;
  }, [card.id]);

  const saveTitle = () => {
    if (deletedRef.current) return;
    const t = titleRef.current.trim();
    if (t && t !== card.title) {
      void actions.updateCard(card.id, { title: t });
    } else if (!t) {
      titleRef.current = card.title;
      setTitle(card.title);
    }
  };

  const saveDescription = () => {
    if (deletedRef.current) return;
    const d = descriptionRef.current.trim();
    const nextDescription = d || null;
    if (nextDescription !== (card.description ?? null)) {
      void actions.updateCard(card.id, { description: nextDescription });
    }
  };

  const flushEdits = () => {
    if (deletedRef.current) return;
    const t = titleRef.current.trim();
    const d = descriptionRef.current.trim();
    const nextDescription = d || null;

    const changes: { title?: string; description?: string | null } = {};
    if (t && t !== card.title) {
      changes.title = t;
    }
    if (nextDescription !== (card.description ?? null)) {
      changes.description = nextDescription;
    }

    if (Object.keys(changes).length > 0) {
      void actions.updateCard(card.id, changes);
    }
  };

  const handleClose = () => {
    flushEdits();
    onClose();
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      handleClose();
    }
  };

  const handleDelete = () => {
    deletedRef.current = true;
    void actions.deleteCard(card.id);
    onClose();
  };

  const handleMoveToList = (targetListId: string) => {
    if (targetListId === card.list_id) return;
    const targetLength =
      boardQuery.data?.cards.filter((c) => c.list_id === targetListId).length ?? 0;
    actions.moveCardLocal(card.id, targetListId, targetLength);
  };

  const addedLabel = `Added ${new Date(card.created_at).toLocaleDateString(undefined, {
    dateStyle: "medium",
  })}`;

  const titleInput = (
    <input
      type="text"
      aria-label="Card title"
      value={title}
      onChange={(e) => {
        const next = e.target.value;
        titleRef.current = next;
        setTitle(next);
      }}
      onBlur={saveTitle}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className="w-full rounded-md bg-transparent text-lg font-semibold text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring"
    />
  );

  const inspectorBody = (
    <div className="board-scroll flex-1 space-y-5 overflow-y-auto px-6 py-5">
      <div>
        <label
          htmlFor="card-detail-list-select"
          className="block text-[11px] uppercase tracking-widest text-muted-foreground"
        >
          List
        </label>
        <Select value={card.list_id} onValueChange={handleMoveToList}>
          <SelectTrigger
            id="card-detail-list-select"
            aria-label="Move to list"
            className="mt-2 border-input bg-input/40 text-xs text-foreground"
          >
            <SelectValue placeholder="Select a list" />
          </SelectTrigger>
          <SelectContent className="abyssal-surface z-[60] font-mono text-xs">
            {sortedLists.map((list) => (
              <SelectItem key={list.id} value={list.id}>
                {list.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div>
        <span className="block text-[11px] uppercase tracking-widest text-muted-foreground">
          Label colour
        </span>
        <div className="mt-2">
          <CardLabelPicker
            value={card.label_color ?? null}
            onChange={(label_color) => void actions.updateCard(card.id, { label_color })}
          />
        </div>
      </div>

      <div>
        <span className="block text-[11px] uppercase tracking-widest text-muted-foreground">
          Priority
        </span>
        <div className="mt-2">
          <PriorityPicker
            value={card.priority ?? null}
            onChange={(priority) => void actions.updateCard(card.id, { priority })}
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="card-detail-description"
          className="block text-[11px] uppercase tracking-widest text-muted-foreground"
        >
          Description
        </label>
        <textarea
          id="card-detail-description"
          rows={5}
          value={description}
          onChange={(e) => {
            const next = e.target.value;
            descriptionRef.current = next;
            setDescription(next);
          }}
          onBlur={saveDescription}
          placeholder="Notes, links, acceptance criteria…"
          className="mt-2 w-full resize-none rounded-lg border border-input bg-input/40 p-3 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-primary/60"
        />
      </div>
    </div>
  );

  const footerActions = (
    <>
      <button
        type="button"
        onClick={handleDelete}
        className="cursor-pointer rounded-lg border border-destructive/40 px-3 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10"
      >
        Delete card
      </button>
      <button
        type="button"
        onClick={handleClose}
        className="cursor-pointer rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
      >
        Close
      </button>
    </>
  );

  if (isMobile) {
    return (
      <Drawer open onOpenChange={handleOpenChange} shouldScaleBackground={false}>
        <DrawerContent className="abyssal-surface flex max-h-[85vh] flex-col border-t border-border text-foreground">
          <DrawerHeader className="flex flex-col gap-1 border-b border-border/60 px-6 pb-4 pt-3 text-left">
            <DrawerTitle className="sr-only">{card.title}</DrawerTitle>
            <CardLabelPill color={card.label_color ?? null} className="mb-3 h-2.5 w-12" />
            {titleInput}
            <DrawerDescription className="text-[11px] text-muted-foreground">
              {addedLabel}
            </DrawerDescription>
          </DrawerHeader>
          {inspectorBody}
          <DrawerFooter className="mt-auto flex-row items-center justify-between border-t border-border/60 px-6 py-4">
            {footerActions}
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Sheet open onOpenChange={handleOpenChange}>
      <SheetContent
        side="right"
        className="abyssal-surface flex w-full flex-col gap-0 border-l border-border p-0 text-foreground sm:max-w-md"
      >
        <SheetHeader className="gap-1 space-y-0 border-b border-border/60 px-6 pb-4 pt-6 pr-12 text-left">
          <SheetTitle className="sr-only">{card.title}</SheetTitle>
          <CardLabelPill color={card.label_color ?? null} className="mb-3 h-2.5 w-12" />
          {titleInput}
          <SheetDescription className="text-[11px] text-muted-foreground">
            {addedLabel}
          </SheetDescription>
        </SheetHeader>
        {inspectorBody}
        <SheetFooter className="mt-auto flex-row items-center justify-between border-t border-border/60 px-6 py-4 sm:justify-between sm:space-x-0">
          {footerActions}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
