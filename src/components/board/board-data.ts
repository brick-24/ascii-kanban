import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { localAuth } from "@/lib/auth";

export type Board = {
  id: string;
  title: string;
  owner_id: string;
  created_at: string;
};

export type List = {
  id: string;
  board_id: string;
  title: string;
  position: number;
  created_at: string;
};

export type Card = {
  id: string;
  list_id: string;
  title: string;
  description: string | null;
  position: number;
  created_at: string;
};

export type BoardData = {
  board: Board;
  lists: List[];
  cards: Card[];
};

export const BOARD_KEY = ["board"] as const;
const STEP = 1000;
const STORAGE_PREFIX = "sharkrello_board_data_";

export const byPosition = (a: { position: number }, b: { position: number }) =>
  a.position - b.position;

function getDefaultBoardData(ownerId: string): BoardData {
  const boardId = "board_main";
  const now = new Date().toISOString();
  return {
    board: {
      id: boardId,
      title: "My Ocean Board",
      owner_id: ownerId,
      created_at: now,
    },
    lists: [
      { id: "list_1", board_id: boardId, title: "Backlog", position: STEP, created_at: now },
      {
        id: "list_2",
        board_id: boardId,
        title: "In progress",
        position: STEP * 2,
        created_at: now,
      },
      { id: "list_3", board_id: boardId, title: "Done", position: STEP * 3, created_at: now },
    ],
    cards: [
      {
        id: "card_1",
        list_id: "list_1",
        title: "Track pelagic shark migrations",
        description: "Monitor acoustic tags and satellite telemetry along the reef edge.",
        position: STEP,
        created_at: now,
      },
      {
        id: "card_2",
        list_id: "list_1",
        title: "Calibrate sonar buoys",
        description: "Verify sonar ping latency and depth telemetry.",
        position: STEP * 2,
        created_at: now,
      },
      {
        id: "card_3",
        list_id: "list_2",
        title: "Map abyssal benthic trench (4000m)",
        description: "Survey hydrothermal vents and deep currents.",
        position: STEP,
        created_at: now,
      },
      {
        id: "card_4",
        list_id: "list_3",
        title: "Deploy ASCII submersible drone",
        description: "Submersible deployed and streaming live ASCII frames.",
        position: STEP,
        created_at: now,
      },
    ],
  };
}

function getStorageKey(ownerId: string): string {
  return `${STORAGE_PREFIX}${ownerId || "guest"}`;
}

export function loadBoardFromStorage(ownerId: string): BoardData {
  if (typeof window === "undefined") {
    return getDefaultBoardData(ownerId);
  }
  const key = getStorageKey(ownerId);
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as BoardData;
      if (parsed.board && Array.isArray(parsed.lists) && Array.isArray(parsed.cards)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error("Error reading board from localStorage:", err);
  }
  const initial = getDefaultBoardData(ownerId);
  saveBoardToStorage(ownerId, initial);
  return initial;
}

export function saveBoardToStorage(ownerId: string, data: BoardData): void {
  if (typeof window === "undefined") return;
  const key = getStorageKey(ownerId);
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch (err) {
    console.error("Error saving board to localStorage:", err);
  }
}

/** Loads the user's board from localStorage (creating a starter one if absent) */
export function useBoard() {
  return useQuery<BoardData>({
    queryKey: BOARD_KEY,
    staleTime: 60_000,
    queryFn: async () => {
      const { data: userResp } = await localAuth.getUser();
      const ownerId = userResp.user?.id ?? "guest";
      return loadBoardFromStorage(ownerId);
    },
  });
}

/**
 * Board mutations with optimistic cache updates persisted to browser localStorage.
 */
export function useBoardActions() {
  const qc = useQueryClient();

  const patch = (updater: (d: BoardData) => BoardData) =>
    qc.setQueryData<BoardData>(BOARD_KEY, (d) => {
      if (!d) return d;
      const next = updater(d);
      saveBoardToStorage(next.board.owner_id, next);
      return next;
    });

  const fail = () => {
    toast.error("That change didn't stick — reloading your board.");
    void qc.invalidateQueries({ queryKey: BOARD_KEY });
  };

  /** Optimistically move a card (across lists) and renumber affected lists. */
  const moveCardLocal = (cardId: string, toListId: string, toIndex: number) => {
    patch((d) => {
      const card = d.cards.find((c) => c.id === cardId);
      if (!card) return d;
      const fromListId = card.list_id;
      const rest = d.cards.filter((c) => c.id !== cardId);
      const target = rest.filter((c) => c.list_id === toListId).sort(byPosition);
      const idx = Math.max(0, Math.min(toIndex, target.length));
      target.splice(idx, 0, { ...card, list_id: toListId });
      const renumbered = new Map<string, Card>();
      const renumber = (arr: Card[]) =>
        arr.forEach((c, i) => renumbered.set(c.id, { ...c, position: (i + 1) * STEP }));
      if (fromListId !== toListId) {
        renumber(rest.filter((c) => c.list_id === fromListId));
      }
      renumber(target);
      return { ...d, cards: d.cards.map((c) => renumbered.get(c.id) ?? c) };
    });
  };

  const persistCardMove = async (_fromListId: string, _toListId: string) => {
    // Already saved to localStorage in patch()
  };

  const addList = async (title = "New list") => {
    const d = qc.getQueryData<BoardData>(BOARD_KEY);
    if (!d) return;
    const position = (d.lists.length ? Math.max(...d.lists.map((l) => l.position)) : 0) + STEP;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    patch((dd) => ({
      ...dd,
      lists: [...dd.lists, { id, board_id: dd.board.id, title, position, created_at: now }],
    }));
  };

  const renameList = async (id: string, title: string) => {
    patch((d) => ({ ...d, lists: d.lists.map((l) => (l.id === id ? { ...l, title } : l)) }));
  };

  const deleteList = async (id: string) => {
    patch((d) => ({
      ...d,
      lists: d.lists.filter((l) => l.id !== id),
      cards: d.cards.filter((c) => c.list_id !== id),
    }));
  };

  /** Optimistically reorder lists and renumber them. */
  const moveListLocal = (listId: string, overListId: string) => {
    patch((d) => {
      const ordered = [...d.lists].sort(byPosition);
      const from = ordered.findIndex((l) => l.id === listId);
      if (from < 0) return d;
      const [moved] = ordered.splice(from, 1);
      if (!moved) return d;
      const overIdx = ordered.findIndex((l) => l.id === overListId);
      if (overIdx < 0) return d;
      ordered.splice(overIdx, 0, moved);
      const renumbered = new Map<string, List>();
      ordered.forEach((l, i) => renumbered.set(l.id, { ...l, position: (i + 1) * STEP }));
      return { ...d, lists: d.lists.map((l) => renumbered.get(l.id) ?? l) };
    });
  };

  const persistListMove = async () => {
    // Already saved to localStorage in patch()
  };

  const addCard = async (listId: string, title: string) => {
    const d = qc.getQueryData<BoardData>(BOARD_KEY);
    if (!d) return;
    const siblings = d.cards.filter((c) => c.list_id === listId);
    const position = (siblings.length ? Math.max(...siblings.map((c) => c.position)) : 0) + STEP;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    patch((dd) => ({
      ...dd,
      cards: [
        ...dd.cards,
        { id, list_id: listId, title, description: null, position, created_at: now },
      ],
    }));
  };

  const updateCard = async (
    id: string,
    changes: { title?: string; description?: string | null },
  ) => {
    patch((d) => ({
      ...d,
      cards: d.cards.map((c) => (c.id === id ? { ...c, ...changes } : c)),
    }));
  };

  const deleteCard = async (id: string) => {
    patch((d) => ({ ...d, cards: d.cards.filter((c) => c.id !== id) }));
  };

  const renameBoard = async (title: string) => {
    patch((cur) => ({ ...cur, board: cur.board ? { ...cur.board, title } : cur.board }));
  };

  return {
    moveCardLocal,
    persistCardMove,
    moveListLocal,
    persistListMove,
    addList,
    renameList,
    deleteList,
    addCard,
    updateCard,
    deleteCard,
    renameBoard,
  };
}
