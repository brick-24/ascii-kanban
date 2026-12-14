import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { BoardImportPayload } from "@/lib/agent-import";

export type Project = {
  id: string;
  title: string;
  created_at: string;
};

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
  is_done?: boolean | undefined;
};

export type Priority = "low" | "medium" | "high";
export const PRIORITY_LEVELS: readonly Priority[] = ["low", "medium", "high"] as const;

export type CardLabelColor = "purple" | "cyan" | "emerald" | "amber" | "rose" | "blue";

export type CardLabelColorOption = {
  id: CardLabelColor;
  label: string;
  className: string;
};

export const CARD_LABEL_COLORS: readonly CardLabelColorOption[] = [
  { id: "purple", label: "Purple", className: "card-label-purple" },
  { id: "cyan", label: "Cyan", className: "card-label-cyan" },
  { id: "emerald", label: "Emerald", className: "card-label-emerald" },
  { id: "amber", label: "Amber", className: "card-label-amber" },
  { id: "rose", label: "Rose", className: "card-label-rose" },
  { id: "blue", label: "Blue", className: "card-label-blue" },
] as const;

export const CARD_LABEL_COLOR_CLASS: Record<CardLabelColor, string> = {
  purple: "card-label-purple",
  cyan: "card-label-cyan",
  emerald: "card-label-emerald",
  amber: "card-label-amber",
  rose: "card-label-rose",
  blue: "card-label-blue",
};

export function isCardLabelColor(value: unknown): value is CardLabelColor {
  return (
    typeof value === "string" && Object.prototype.hasOwnProperty.call(CARD_LABEL_COLOR_CLASS, value)
  );
}

export type Card = {
  id: string;
  list_id: string;
  title: string;
  description: string | null;
  priority?: Priority | null;
  label_color?: CardLabelColor | null;
  position: number;
  created_at: string;
  completed?: boolean | undefined;
  due_date?: string | null | undefined;
  subtasks?: ReadonlyArray<{ id: string; title: string; done: boolean }> | undefined;
};

export type PriorityBreakdownKey = Priority | "none";
export type LabelBreakdownKey = CardLabelColor | "none";

export type ListProgressItem = {
  listId: string;
  title: string;
  isDoneList: boolean;
  total: number;
  done: number;
  remaining: number;
};

export type PriorityBreakdownItem = {
  priority: PriorityBreakdownKey;
  label: string;
  total: number;
  done: number;
  remaining: number;
};

export type LabelBreakdownItem = {
  color: LabelBreakdownKey;
  label: string;
  total: number;
  done: number;
  remaining: number;
};

export type SubtaskSummary = {
  total: number;
  done: number;
  remaining: number;
  completionPercent: number;
};

export type DueDateSummary = {
  withDueDate: number;
  overdue: number;
  dueSoon: number;
  completedWithDueDate: number;
};

export type BoardProgress = {
  totalCards: number;
  doneCards: number;
  remainingCards: number;
  completionPercent: number;
  hasDoneList: boolean;
  byList: ListProgressItem[];
  byPriority: PriorityBreakdownItem[];
  byLabel: LabelBreakdownItem[];
  subtasks: SubtaskSummary | null;
  dueDates: DueDateSummary | null;
};

export type ProjectProgressSummary = {
  projectId: string;
  totalCards: number;
  doneCards: number;
  remainingCards: number;
  completionPercent: number;
};

export type BoardData = {
  board: Board;
  lists: List[];
  cards: Card[];
};

export const boardQueryKey = (projectId: string) => ["board", projectId] as const;

const STEP = 1000;
const PROJECTS_KEY = "shark_board_projects";
const ACTIVE_PROJECT_KEY = "shark_board_active_project_id";
const STORAGE_PREFIX = "shark_board_project_data_";
const LEGACY_GUEST_KEY = "shark_board_data_guest";
const DEFAULT_PROJECT_ID = "board_main";

export const byPosition = (a: { position: number }, b: { position: number }) =>
  a.position - b.position;

const DUE_SOON_WINDOW_MS = 48 * 60 * 60 * 1000;

const PRIORITY_BUCKETS: ReadonlyArray<{ priority: PriorityBreakdownKey; label: string }> = [
  { priority: "high", label: "High" },
  { priority: "medium", label: "Medium" },
  { priority: "low", label: "Low" },
  { priority: "none", label: "None" },
];

const LABEL_BUCKETS: ReadonlyArray<{ color: LabelBreakdownKey; label: string }> = [
  ...CARD_LABEL_COLORS.map((c) => ({ color: c.id as LabelBreakdownKey, label: c.label })),
  { color: "none", label: "None" },
];

function incrementBucket(
  map: Map<string, { total: number; done: number }>,
  key: string,
  done: boolean,
) {
  const entry = map.get(key);
  if (entry) {
    entry.total += 1;
    if (done) entry.done += 1;
  } else {
    map.set(key, { total: 1, done: done ? 1 : 0 });
  }
}

/** Returns whether a list represents completed work. */
export function isDoneList(list: List): boolean {
  if (typeof list.is_done === "boolean") return list.is_done;
  return list.title.trim().toLowerCase() === "done";
}

/** Returns whether a card is completed, preferring its explicit flag over its list. */
export function isCardDone(card: Card, list?: List): boolean {
  if (typeof card.completed === "boolean") return card.completed;
  return list ? isDoneList(list) : false;
}

/** Computes completion, list, priority, label, subtask, and due-date metrics for a board. */
export function getBoardProgress(data: BoardData, now: Date = new Date()): BoardProgress {
  const sortedLists = [...data.lists].sort(byPosition);
  const listById = new Map(sortedLists.map((l) => [l.id, l]));
  const hasDoneList = sortedLists.some((l) => isDoneList(l));

  const listCounts = new Map<string, { total: number; done: number }>();
  const priorityCounts = new Map<string, { total: number; done: number }>();
  const labelCounts = new Map<string, { total: number; done: number }>();

  let doneCards = 0;
  let subtaskTotal = 0;
  let subtaskDone = 0;
  let withDueDate = 0;
  let overdue = 0;
  let dueSoon = 0;
  let completedWithDueDate = 0;
  const nowMs = now.getTime();

  for (const card of data.cards) {
    const done = isCardDone(card, listById.get(card.list_id));
    if (done) doneCards += 1;

    incrementBucket(listCounts, card.list_id, done);

    const priorityKey: PriorityBreakdownKey =
      card.priority === "high" || card.priority === "medium" || card.priority === "low"
        ? card.priority
        : "none";
    incrementBucket(priorityCounts, priorityKey, done);

    const labelKey: LabelBreakdownKey =
      card.label_color && isCardLabelColor(card.label_color) ? card.label_color : "none";
    incrementBucket(labelCounts, labelKey, done);

    for (const subtask of card.subtasks ?? []) {
      subtaskTotal += 1;
      if (subtask.done) subtaskDone += 1;
    }

    if (typeof card.due_date === "string" && card.due_date.trim() !== "") {
      const dueMs = Date.parse(card.due_date);
      if (!Number.isNaN(dueMs)) {
        withDueDate += 1;
        if (done) {
          completedWithDueDate += 1;
        } else if (dueMs < nowMs) {
          overdue += 1;
        } else if (dueMs <= nowMs + DUE_SOON_WINDOW_MS) {
          dueSoon += 1;
        }
      }
    }
  }

  const totalCards = data.cards.length;
  const remainingCards = totalCards - doneCards;
  const completionPercent = totalCards === 0 ? 0 : Math.round((doneCards / totalCards) * 100);

  const byList: ListProgressItem[] = sortedLists.map((list) => {
    const counts = listCounts.get(list.id);
    const total = counts?.total ?? 0;
    const done = counts?.done ?? 0;
    return {
      listId: list.id,
      title: list.title,
      isDoneList: isDoneList(list),
      total,
      done,
      remaining: total - done,
    };
  });

  const byPriority: PriorityBreakdownItem[] = PRIORITY_BUCKETS.map(({ priority, label }) => {
    const counts = priorityCounts.get(priority);
    const total = counts?.total ?? 0;
    const done = counts?.done ?? 0;
    return { priority, label, total, done, remaining: total - done };
  });

  const byLabel: LabelBreakdownItem[] = LABEL_BUCKETS.map(({ color, label }) => {
    const counts = labelCounts.get(color);
    const total = counts?.total ?? 0;
    const done = counts?.done ?? 0;
    return { color, label, total, done, remaining: total - done };
  });

  const subtasks: SubtaskSummary | null =
    subtaskTotal === 0
      ? null
      : {
          total: subtaskTotal,
          done: subtaskDone,
          remaining: subtaskTotal - subtaskDone,
          completionPercent: Math.round((subtaskDone / subtaskTotal) * 100),
        };

  const dueDates: DueDateSummary | null =
    withDueDate === 0 ? null : { withDueDate, overdue, dueSoon, completedWithDueDate };

  return {
    totalCards,
    doneCards,
    remainingCards,
    completionPercent,
    hasDoneList,
    byList,
    byPriority,
    byLabel,
    subtasks,
    dueDates,
  };
}

/** Loads a project's board from localStorage and returns its progress summary. */
export function getProjectProgressSummary(projectId: string): ProjectProgressSummary {
  const { totalCards, doneCards, remainingCards, completionPercent } = getBoardProgress(
    loadBoardFromStorage(projectId),
  );
  return { projectId, totalCards, doneCards, remainingCards, completionPercent };
}

function getDefaultBoardData(projectId: string, title = "My Ocean Board"): BoardData {
  const now = new Date().toISOString();
  const isStarter = projectId === DEFAULT_PROJECT_ID;
  const list1Id = isStarter ? "list_1" : `${projectId}_list_1`;
  const list2Id = isStarter ? "list_2" : `${projectId}_list_2`;
  const list3Id = isStarter ? "list_3" : `${projectId}_list_3`;

  return {
    board: {
      id: projectId,
      title,
      owner_id: "local",
      created_at: now,
    },
    lists: [
      { id: list1Id, board_id: projectId, title: "Backlog", position: STEP, created_at: now },
      {
        id: list2Id,
        board_id: projectId,
        title: "In progress",
        position: STEP * 2,
        created_at: now,
      },
      { id: list3Id, board_id: projectId, title: "Done", position: STEP * 3, created_at: now },
    ],
    cards: isStarter
      ? [
          {
            id: "card_1",
            list_id: list1Id,
            title: "Track pelagic shark migrations",
            description: "Monitor acoustic tags and satellite telemetry along the reef edge.",
            priority: "high",
            position: STEP,
            created_at: now,
          },
          {
            id: "card_2",
            list_id: list1Id,
            title: "Calibrate sonar buoys",
            description: "Verify sonar ping latency and depth telemetry.",
            priority: "medium",
            position: STEP * 2,
            created_at: now,
          },
          {
            id: "card_3",
            list_id: list2Id,
            title: "Map abyssal benthic trench (4000m)",
            description: "Survey hydrothermal vents and deep currents.",
            priority: "high",
            position: STEP,
            created_at: now,
          },
          {
            id: "card_4",
            list_id: list3Id,
            title: "Deploy ASCII submersible drone",
            description: "Submersible deployed and streaming live ASCII frames.",
            priority: "low",
            position: STEP,
            created_at: now,
          },
        ]
      : [],
  };
}

function getStorageKey(projectId: string): string {
  return `${STORAGE_PREFIX}${projectId || DEFAULT_PROJECT_ID}`;
}

function saveProjectsIndex(projects: Project[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
  } catch (err) {
    console.error("Error saving projects to localStorage:", err);
  }
}

/** Lists all saved projects, seeding a starter project on first visit. */
export function listProjects(): Project[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PROJECTS_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw) as Project[];
      if (Array.isArray(parsed)) return parsed;
    }

    // Migrate legacy single-board guest storage if present.
    const legacyRaw = window.localStorage.getItem(LEGACY_GUEST_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as BoardData;
      if (legacy?.board) {
        const migrated: Project = {
          id: legacy.board.id || DEFAULT_PROJECT_ID,
          title: legacy.board.title || "My Ocean Board",
          created_at: legacy.board.created_at || new Date().toISOString(),
        };
        writeBoardData(migrated.id, legacy);
        saveProjectsIndex([migrated]);
        return [migrated];
      }
    }
  } catch (err) {
    console.error("Error reading projects from localStorage:", err);
  }

  const starterData = getDefaultBoardData(DEFAULT_PROJECT_ID);
  const starter: Project = {
    id: starterData.board.id,
    title: starterData.board.title,
    created_at: starterData.board.created_at,
  };
  writeBoardData(starter.id, starterData);
  saveProjectsIndex([starter]);
  return [starter];
}

/**
 * Registers the default project in an empty index so the board that /board opens is
 * always listed. Board data already saved under that id (e.g. orphaned by an earlier
 * delete-all) is kept and its title reused; otherwise an empty default board is saved.
 */
function ensureDefaultProjectRegistered(): Project[] {
  const existing = readStoredBoard(DEFAULT_PROJECT_ID);
  const data = existing ?? { ...getDefaultBoardData(DEFAULT_PROJECT_ID), cards: [] as Card[] };
  if (!existing) writeBoardData(DEFAULT_PROJECT_ID, data);
  const project: Project = {
    id: DEFAULT_PROJECT_ID,
    title: data.board.title || "My Ocean Board",
    created_at: data.board.created_at || new Date().toISOString(),
  };
  saveProjectsIndex([project]);
  return [project];
}

/** Resolves the active project id from URL search params or localStorage. */
export function getActiveProjectId(): string {
  if (typeof window === "undefined") return DEFAULT_PROJECT_ID;
  let projects = listProjects();
  if (projects.length === 0) projects = ensureDefaultProjectRegistered();

  const paramId = new URLSearchParams(window.location.search).get("project");
  if (paramId && projects.some((p) => p.id === paramId)) {
    setActiveProjectId(paramId);
    return paramId;
  }

  const stored = window.localStorage.getItem(ACTIVE_PROJECT_KEY);
  if (stored && projects.some((p) => p.id === stored)) {
    return stored;
  }

  const fallback = projects[0]?.id ?? DEFAULT_PROJECT_ID;
  setActiveProjectId(fallback);
  return fallback;
}

export function setActiveProjectId(projectId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACTIVE_PROJECT_KEY, projectId);
  } catch (err) {
    console.error("Error saving active project id:", err);
  }
}

/** Creates a new project with default lists, sets it active, and returns it. */
export function createProject(title: string): Project {
  const cleanTitle = title.trim() || "Untitled Project";
  const id = crypto.randomUUID();
  const boardData = getDefaultBoardData(id, cleanTitle);
  const project: Project = {
    id,
    title: cleanTitle,
    created_at: boardData.board.created_at,
  };
  writeBoardData(id, boardData);
  const next = [...listProjects(), project];
  saveProjectsIndex(next);
  setActiveProjectId(id);
  return project;
}

/** Deletes a project and its board data from localStorage. */
export function deleteProject(projectId: string): Project[] {
  const next = listProjects().filter((p) => p.id !== projectId);
  saveProjectsIndex(next);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(getStorageKey(projectId));
      if (window.localStorage.getItem(ACTIVE_PROJECT_KEY) === projectId) {
        if (next[0]) window.localStorage.setItem(ACTIVE_PROJECT_KEY, next[0].id);
        else window.localStorage.removeItem(ACTIVE_PROJECT_KEY);
      }
    } catch (err) {
      console.error("Error deleting project from localStorage:", err);
    }
  }
  return next;
}

function renameProjectInIndex(projectId: string, title: string): void {
  const projects = listProjects();
  if (!projects.some((p) => p.id === projectId)) return;
  saveProjectsIndex(projects.map((p) => (p.id === projectId ? { ...p, title } : p)));
}

/** Reads a valid saved board for a project, or null if none is stored. */
function readStoredBoard(projectId: string): BoardData | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getStorageKey(projectId));
    if (raw) {
      const parsed = JSON.parse(raw) as BoardData;
      if (parsed.board && Array.isArray(parsed.lists) && Array.isArray(parsed.cards)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error("Error reading board from localStorage:", err);
  }
  return null;
}

export function loadBoardFromStorage(projectId: string): BoardData {
  if (typeof window === "undefined") {
    return getDefaultBoardData(projectId);
  }
  const stored = readStoredBoard(projectId);
  if (stored) return stored;
  const title = listProjects().find((p) => p.id === projectId)?.title ?? "My Ocean Board";
  const initial = getDefaultBoardData(projectId, title);
  saveBoardToStorage(projectId, initial);
  return initial;
}

/** Writes board data without touching the projects index (for callers that manage it). */
function writeBoardData(projectId: string, data: BoardData): void {
  if (typeof window === "undefined") return;
  const key = getStorageKey(projectId);
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch (err) {
    console.error("Error saving board to localStorage:", err);
  }
}

/**
 * Saves a board and makes sure its project is in the projects index, so saved board
 * data can never be left unlisted (e.g. a stale tab editing a project deleted elsewhere).
 */
export function saveBoardToStorage(projectId: string, data: BoardData): void {
  if (typeof window === "undefined") return;
  writeBoardData(projectId, data);
  const projects = listProjects();
  if (projects.some((p) => p.id === projectId)) return;
  saveProjectsIndex([
    ...projects,
    {
      id: projectId,
      title: data.board?.title || "My Ocean Board",
      created_at: data.board?.created_at || new Date().toISOString(),
    },
  ]);
}

export type ImportBoardResult = {
  projectId: string;
  addedCards: number;
  addedLists: number;
};

/**
 * Imports lists and cards from an agent payload into the target project (creating it
 * if `payload.project` does not match an existing project case-insensitively) and
 * persists the updated board to localStorage.
 */
export function importBoardPayload(
  payload: BoardImportPayload,
  fallbackProjectId?: string,
): ImportBoardResult {
  const projects = listProjects();
  let targetProjectId: string;

  const requestedProject = payload.project?.trim();
  if (requestedProject) {
    const existing = projects.find(
      (p) => p.title.trim().toLowerCase() === requestedProject.toLowerCase(),
    );
    if (existing) {
      targetProjectId = existing.id;
      setActiveProjectId(targetProjectId);
    } else {
      targetProjectId = createProject(requestedProject).id;
    }
  } else {
    targetProjectId = fallbackProjectId || getActiveProjectId();
    if (fallbackProjectId) {
      setActiveProjectId(targetProjectId);
    }
  }

  const boardData = loadBoardFromStorage(targetProjectId);
  const now = new Date().toISOString();
  let addedLists = 0;
  let addedCards = 0;

  let maxListPos = boardData.lists.reduce((max, l) => Math.max(max, l.position), 0);
  const maxCardPosByList = new Map<string, number>();
  for (const c of boardData.cards) {
    const prev = maxCardPosByList.get(c.list_id) ?? 0;
    if (c.position > prev) maxCardPosByList.set(c.list_id, c.position);
  }

  const findOrCreateList = (title: string): List => {
    const cleanTitle = title.trim();
    const normalized = cleanTitle.toLowerCase();
    const existing = boardData.lists.find((l) => l.title.trim().toLowerCase() === normalized);
    if (existing) return existing;

    maxListPos += STEP;
    const created: List = {
      id: crypto.randomUUID(),
      board_id: boardData.board.id,
      title: cleanTitle,
      position: maxListPos,
      created_at: now,
    };
    boardData.lists.push(created);
    addedLists += 1;
    return created;
  };

  const appendCard = (
    listId: string,
    card: { title: string; description?: string; priority?: Priority },
  ) => {
    const nextPos = (maxCardPosByList.get(listId) ?? 0) + STEP;
    maxCardPosByList.set(listId, nextPos);
    boardData.cards.push({
      id: crypto.randomUUID(),
      list_id: listId,
      title: card.title.trim(),
      description: card.description ?? null,
      priority: card.priority ?? null,
      position: nextPos,
      created_at: now,
    });
    addedCards += 1;
  };

  for (const importList of payload.lists ?? []) {
    const targetList = findOrCreateList(importList.title);
    for (const card of importList.cards ?? []) {
      appendCard(targetList.id, card);
    }
  }

  if (payload.cards && payload.cards.length > 0) {
    const defaultList = [...boardData.lists].sort(byPosition)[0] ?? findOrCreateList("Backlog");
    for (const card of payload.cards) {
      const targetList = card.list ? findOrCreateList(card.list) : defaultList;
      appendCard(targetList.id, card);
    }
  }

  saveBoardToStorage(targetProjectId, boardData);
  return { projectId: targetProjectId, addedCards, addedLists };
}

/** Loads the selected project's board from localStorage (creating a starter one if absent). */
export function useBoard(projectId?: string) {
  const resolvedId = projectId ?? getActiveProjectId();
  return useQuery<BoardData>({
    queryKey: boardQueryKey(resolvedId),
    staleTime: 60_000,
    queryFn: async () => loadBoardFromStorage(resolvedId),
  });
}

/**
 * Board mutations with optimistic cache updates persisted to browser localStorage.
 */
export function useBoardActions(projectId?: string) {
  const qc = useQueryClient();
  const resolvedId = projectId ?? getActiveProjectId();
  const queryKey = boardQueryKey(resolvedId);

  const patch = (updater: (d: BoardData) => BoardData) =>
    qc.setQueryData<BoardData>(queryKey, (d) => {
      if (!d) return d;
      const next = updater(d);
      saveBoardToStorage(resolvedId, next);
      return next;
    });

  const fail = () => {
    toast.error("That change didn't stick — reloading your board.");
    void qc.invalidateQueries({ queryKey });
  };
  void fail;

  /**
   * Optimistically move a card (within or across lists) and renumber affected lists.
   *
   * `toIndex` is the insertion index in the destination list with the moved card removed
   * (so for same-list moves, passing the target card's index in the full list gives
   * `arrayMove` semantics: dragging down places the card after the target card, and
   * dragging up places it before).
   */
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
        renumber(rest.filter((c) => c.list_id === fromListId).sort(byPosition));
      }
      renumber(target);
      return { ...d, cards: d.cards.map((c) => renumbered.get(c.id) ?? c) };
    });
  };

  const persistCardMove = async (_fromListId: string, _toListId: string) => {
    // Already saved to localStorage in patch()
  };

  const addList = async (title = "New list") => {
    const d = qc.getQueryData<BoardData>(queryKey);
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

  const addCard = async (
    listId: string,
    title: string,
    options?: {
      description?: string | null;
      priority?: Priority | null;
      label_color?: CardLabelColor | null;
    },
  ) => {
    const d = qc.getQueryData<BoardData>(queryKey);
    if (!d) return;
    const siblings = d.cards.filter((c) => c.list_id === listId);
    const position = (siblings.length ? Math.max(...siblings.map((c) => c.position)) : 0) + STEP;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    patch((dd) => ({
      ...dd,
      cards: [
        ...dd.cards,
        {
          id,
          list_id: listId,
          title,
          description: options?.description ?? null,
          priority: options?.priority ?? null,
          label_color: options?.label_color ?? null,
          position,
          created_at: now,
        },
      ],
    }));
  };

  const updateCard = async (
    id: string,
    changes: {
      title?: string;
      description?: string | null;
      priority?: Priority | null;
      label_color?: CardLabelColor | null;
    },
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
    renameProjectInIndex(resolvedId, title);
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
